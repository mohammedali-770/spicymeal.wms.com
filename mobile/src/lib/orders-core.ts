// Orders & Delivery, native (the website's BranchOrder, DayOrderEditor, BranchOrders, BranchReceive, OrderDetail,
// ManagerOrders, ManagerReview and Picking in public/app.js): shapes, words and the small rules the screens share.
// Pure functions only, so they can be tested without a phone.

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';
// The website's order badge words (STATUS_LABEL in public/app.js); same as today-core's, kept here so this file
// has no imports and the tests can load it as it is.
export const ORDER_STATUS: Record<string, [string, Tone]> = {
  DRAFT: ['Draft', 'warn'], SUBMITTED: ['Submitted', 'info'], ACCEPTED: ['Accepted', 'ok'], ASSIGNED: ['Assigned', 'gold'],
  DISPATCHED: ['Dispatched', 'gold'], RECEIVED: ['Received', 'ok'], REJECTED: ['Rejected', 'bad'],
};
export const srcWord = (code: string | undefined) => (code?.toUpperCase().startsWith('F') ? 'Factory' : 'Warehouse');
export type Status = 'DRAFT' | 'SUBMITTED' | 'ACCEPTED' | 'ASSIGNED' | 'DISPATCHED' | 'RECEIVED' | 'REJECTED';

// GET /api/orders (services.js listOrders)
export interface OrderRow {
  id: number; order_date: string; status: Status; branch_id: number; branch_name: string; branch_code: string;
  warehouse_id: number; source_name: string; source_code: string; driver_name: string | null; line_count: number;
  requested_total: number; accepted_total: number | null; received_total: number; discrepancies: number; too_late: number | boolean;
  accepted_at?: string | null;
  urgent?: number | boolean; urgent_reason?: string | null; // a second order of the day that could not wait, with the branch's reason
}
export interface OrderLine {
  item_id: number; item_code: string; item_name: string; item_name_ar: string | null; category: string; unit: string;
  reorder_level: number | null; requested_quantity: number; accepted_quantity: number | null; received_quantity: number | null;
  stock?: number;
  short_asked?: number; short_reason?: string | null; short_note?: string | null; // arrived short: the manager's reason, or still asked for
}
export interface Section { section: string; driver_id: number | null; driver_name: string | null; loaded_at: string | null; delivered_at: string | null }
// GET /api/orders/:id (services.js getOrder)
export interface Order extends Omit<OrderRow, 'line_count' | 'requested_total' | 'accepted_total' | 'received_total'> {
  submitted_at: string | null; accepted_at: string | null; dispatched_at: string | null; delivered_at: string | null; received_at: string | null;
  reject_reason: string | null; accepted_by_name?: string | null; dispatched_by_name: string | null; received_by_name: string | null; receiving_notes: string | null;
  sequence: number | null; version: string; sections: Section[]; lines: OrderLine[];
  totals: { requested: number; accepted: number; received: number };
}
export interface Item { id: number; item_code: string; item_name: string; item_name_ar: string | null; category: string; unit: string }
export interface Source { id: number; name: string; code: string }
// GET /api/branch/day-order (services.js branchDayOrder)
export interface DayPart { source: Source; editable: boolean; reason: string | null; order: (Order & { status: Status }) | null }
export interface DayOrder { date: string; deadline: string | null; closed?: boolean; parts: DayPart[] }
export interface DayDates { free_dates: string[]; suggested_date: string | null }
export interface Suggest { last: { lines: { item_id: number; quantity: number }[] } | null; usual: { lines: { item_id: number; quantity: number }[] } | null }

// The order badge: "Received · 2 differences" in red when the branch got something else than was sent.
export function badgeOf(status: string | undefined, diffs = 0): { phrase: string; vars?: Record<string, number>; tone: Tone } {
  if (!status) return { phrase: 'Not started', tone: 'plain' };
  if (status === 'RECEIVED' && diffs > 0) return { phrase: diffs > 1 ? 'Received · {n} differences' : 'Received · {n} difference', vars: { n: diffs }, tone: 'bad' };
  const [phrase, tone] = ORDER_STATUS[status] ?? [status, 'plain'];
  return { phrase, tone };
}

// Branch "Daily Order": open orders grouped by day, earliest first, warehouse before factory.
export function openByDay(rows: OrderRow[]): [string, OrderRow[]][] {
  const days = new Map<string, OrderRow[]>();
  [...rows].sort((x, y) => x.order_date.localeCompare(y.order_date) || x.warehouse_id - y.warehouse_id).forEach((o) => {
    if (!days.has(o.order_date)) days.set(o.order_date, []);
    days.get(o.order_date)!.push(o);
  });
  return [...days];
}
// What a day card offers: Continue (a draft), Edit order (sent, still open), or only View (too late).
export function dayAction(os: OrderRow[]): 'view' | 'continue' | 'edit' {
  if (os.every((o) => o.too_late)) return 'view';
  return os.some((o) => o.status === 'DRAFT' && !o.too_late) ? 'continue' : 'edit';
}
export function partState(o: OrderRow): string {
  return o.too_late ? 'Too late to send' : o.status === 'DRAFT' ? 'Not sent yet' : 'Sent — waiting for approval';
}

const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const WEEKDAY = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'] };
// "Today", "Tomorrow" or the weekday, in the person's language (Today/Tomorrow go through t()).
export function dayWord(d: string, today: string, lang: 'en' | 'ar' = 'en'): { phrase?: string; word: string } {
  if (d === today) return { phrase: 'Today', word: lang === 'ar' ? 'اليوم' : 'Today' };
  if (d === addDays(today, 1)) return { phrase: 'Tomorrow', word: lang === 'ar' ? 'غداً' : 'Tomorrow' };
  return { word: WEEKDAY[lang][new Date(d + 'T00:00:00Z').getUTCDay()] };
}

export const categoriesOf = <X extends { category: string }>(list: X[]) => [...new Set(list.map((i) => i.category))];

// A typed quantity: empty is 0; whole numbers of 0 or more only, otherwise NaN.
export function parseQty(s: string | undefined): number {
  const v = (s ?? '').trim();
  if (v === '') return 0;
  return /^\d+$/.test(v) ? Number(v) : NaN;
}
export const stepQty = (s: string | undefined, d: number) => { const v = Math.max(0, (Number.isFinite(parseQty(s)) ? parseQty(s) : 0) + d); return v ? String(v) : ''; };

// The day editor: the quantities of the editable parts, which are wrong, and the lines to send.
export function readDay(parts: DayPart[], lists: Item[][], qty: Record<number, string>) {
  const lines: { item_id: number; quantity: number; src: number }[] = [];
  let bad = 0;
  parts.forEach((p, k) => {
    if (!p.editable) return;
    for (const i of lists[k] ?? []) {
      const v = parseQty(qty[i.id]);
      if (Number.isNaN(v)) bad++;
      else if (v > 0) lines.push({ item_id: i.id, quantity: v, src: p.source.id });
    }
  });
  const per = parts.filter((p) => p.editable).map((p) => ({ source: p.source, n: lines.filter((l) => l.src === p.source.id).length })).filter((x) => x.n);
  return { lines, bad, per, units: lines.reduce((a, l) => a + l.quantity, 0) };
}
// The quantities already on the day's orders (rejected and too-late ones start empty).
export function startQty(parts: DayPart[]): Record<number, string> {
  const q: Record<number, string> = {};
  for (const p of parts) {
    if (!p.order || p.order.status === 'REJECTED' || p.order.too_late) continue;
    for (const l of p.order.lines) q[l.item_id] = String(l.requested_quantity);
  }
  return q;
}
// Quick fill: last order or usual for the weekday, for the editable parts that have one.
export function fillFrom(parts: DayPart[], lists: Item[][], sug: Suggest[], kind: 'last' | 'usual', qty: Record<number, string>) {
  const edit = parts.map((p, k) => [p, k] as const).filter(([p]) => p.editable);
  const got = edit.map(([p, k]) => [p, k, sug[k]?.[kind]] as const).filter(([, , x]) => x);
  if (!got.length) return null;
  const want = new Map(got.flatMap(([, , x]) => x!.lines.map((l) => [l.item_id, l.quantity] as const)));
  const next = { ...qty };
  for (const [, k] of got) for (const i of lists[k] ?? []) next[i.id] = want.get(i.id) ? String(want.get(i.id)) : '';
  return { qty: next, n: want.size };
}
export const sentAllOf = (parts: DayPart[]) => { const e = parts.filter((p) => p.editable); return e.length > 0 && e.every((p) => p.order?.status === 'SUBMITTED'); };

// Receiving: pre-filled with what was sent; the differences go to the warehouse.
export function readReceive(lines: OrderLine[], got: Record<number, string>) {
  let bad = 0;
  const diffs: { item_name: string; item_name_ar: string | null; sent: number; got: number }[] = [];
  const out = lines.map((l) => {
    const s = (got[l.item_id] ?? String(l.accepted_quantity ?? 0)).trim();
    const v = s === '' ? NaN : parseQty(s);
    const sent = l.accepted_quantity ?? 0;
    if (Number.isNaN(v)) bad++;
    else if (v !== sent) diffs.push({ item_name: l.item_name, item_name_ar: l.item_name_ar, sent, got: v });
    return { item_id: l.item_id, received_quantity: v };
  });
  return { out, bad, diffs };
}

// Order lifecycle, as on the website's order page.
export function lifecycle(o: Order): { phrase: string; vars?: Record<string, string>; at: string | null }[] {
  return [
    { phrase: 'Requested', at: o.submitted_at },
    { phrase: 'Accepted', at: o.accepted_at },
    o.dispatched_by_name ? { phrase: 'Loaded · {name}', vars: { name: o.dispatched_by_name }, at: o.dispatched_at } : { phrase: 'Loaded', at: o.dispatched_at },
    ...(o.delivered_at ? [{ phrase: 'Delivered (driver)', at: o.delivered_at }] : []),
    { phrase: 'Received', at: o.received_at },
  ];
}
export function sectionWhere(x: Section): { phrase: string; at?: string } {
  if (x.delivered_at) return { phrase: 'Delivered {at}', at: x.delivered_at };
  if (x.loaded_at) return { phrase: 'On the way since {at}', at: x.loaded_at };
  return { phrase: x.driver_id ? 'To load' : 'No car yet' };
}
// The branch sees the cars only once something is on its way (or a car is chosen).
export const showCars = (o: Order, role: string) => o.sections?.length > 0 && !(role === 'BRANCH' && !['DISPATCHED', 'RECEIVED'].includes(o.status) && !o.sections.some((x) => x.driver_id));

// Manager review: accepted quantities against what is in stock.
// A rejected order can still be accepted by the department that rejected it, until its day has passed.
export const reviewFirst = (o: Order) => o.status === 'SUBMITTED' || o.status === 'REJECTED';
export const reviewEditable = (o: Order, role: string, today: string) => role === 'WAREHOUSE_MANAGER' && (['SUBMITTED', 'ACCEPTED', 'ASSIGNED'].includes(o.status) || (o.status === 'REJECTED' && o.order_date >= today));
export function reviewStart(o: Order): Record<number, string> {
  const first = reviewFirst(o);
  return Object.fromEntries(o.lines.map((l) => [l.item_id, String(first ? l.requested_quantity : l.accepted_quantity ?? 0)]));
}
export function readReview(o: Order, val: Record<number, string>) {
  const first = reviewFirst(o);
  let total = 0, invalid = 0, short = 0, changed = 0;
  const rows = o.lines.map((l) => {
    const v = parseQty(val[l.item_id]);
    const ok = !Number.isNaN(v);
    const avail = (l.stock ?? 0) + (first ? 0 : l.accepted_quantity ?? 0);
    const after = avail - (ok ? v : 0);
    if (!ok) invalid++;
    else { total += v; if (after < 0) short++; if (!first && v !== (l.accepted_quantity ?? 0)) changed++; }
    const reorder = ok && after >= 0 && l.reorder_level !== null && l.reorder_level !== undefined && after <= l.reorder_level;
    return { item_id: l.item_id, v, ok, avail, after, reorder };
  });
  const canSave = !invalid && total > 0 && (first || changed > 0);
  const lines = o.lines.map((l) => ({ item_id: l.item_id, accepted_quantity: Number.isNaN(parseQty(val[l.item_id])) ? 0 : parseQty(val[l.item_id]) }));
  return { rows, total, invalid, short, changed, canSave, lines };
}

// Warehouse "Daily Orders" filters (the website's ManagerOrders).
export const ORDER_FILTERS: [string, string][] = [
  ['', 'All statuses'], ['SUBMITTED', 'Submitted'], ['ACCEPTED', 'Accepted'], ['ASSIGNED', 'Assigned'], ['DISPATCHED', 'Dispatched'],
  ['RECEIVED', 'Received'], ['REJECTED', 'Rejected'], ['ACCEPTED,ASSIGNED,DISPATCHED,RECEIVED', 'All accepted'], ['RECEIVED|diff', 'Received with differences'],
];
export function ordersQuery(f: { date?: string; branch_id?: string; status?: string; diff?: string }): string {
  const p = new URLSearchParams();
  if (f.date && f.date !== 'all') p.set('date', f.date);
  if (f.branch_id) p.set('branch_id', f.branch_id);
  if (f.status) p.set('status', f.status);
  if (f.diff) p.set('diff', f.diff);
  const s = p.toString();
  return s ? '?' + s : '';
}

// Drivers & Picking (GET /api/picking): cars are loaded by section.
export type Stage = 'TO_LOAD' | 'ON_THE_WAY' | 'DELIVERED';
export const STAGE: Record<Stage, [string, Tone]> = { TO_LOAD: ['To load', 'ok'], ON_THE_WAY: ['On the way', 'gold'], DELIVERED: ['Delivered', 'ok'] };
export interface PLine { item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string; quantity: number }
export interface PPart { id: number; order_id: number; section: string; driver_id: number | null; loaded_at: string | null; source_code: string; source_name: string; lines: PLine[]; stage: Stage }
export interface PStop { branch_id: number; branch_name: string; branch_code: string; sequence: number | null; stage?: Stage; parts: PPart[] }
export interface PPickup { source_code: string; source_name: string; sections: string[]; loaded: boolean; totals: { item_code: string; item_name: string; quantity: number; lots?: { lot_code: string; supplier_lot: string | null; expiry_date: string; quantity: number; expired: boolean }[] }[] }
export interface PDriver { id: number; name: string; phone: string | null; active: number; sections: string[]; to_load: number; stops: PStop[]; pickups: PPickup[]; item_totals: { quantity: number }[] }
export interface PSection { section: string; source_code: string; source_name: string; branches: number; unassigned: number; driver_ids: number[]; loaded: number }
export interface Picking { date: string; can_assign: boolean; sections: PSection[]; unassigned: PStop[]; drivers: PDriver[] }
export interface Driver { id: number; name: string; active: number }

// One car for the whole section, several, or none yet.
export function sectionCar(x: PSection): { one: number | null; mixed: boolean; done: boolean } {
  return {
    one: x.driver_ids.length === 1 && !x.unassigned ? x.driver_ids[0] : null,
    mixed: x.driver_ids.length > 1 || (x.driver_ids.length > 0 && x.unassigned > 0),
    done: x.loaded === x.branches,
  };
}
export const unitsOf = (d: PDriver) => d.item_totals.reduce((n, i) => n + i.quantity, 0);
export const needsCar = (p: Picking) => p.unassigned.reduce((n, st) => n + st.parts.length, 0);

// Short deliveries: a branch received less than was sent, and the manager of that warehouse or factory says why.
export const SHORT_REASON: Record<string, string> = { LOADING: 'Loading mistake', DRIVER: 'Driver', DAMAGED: 'Damaged', COUNTING: 'Counting mistake' };
export interface ShortRow {
  id: number; order_id: number; order_date: string; item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string;
  sent: number; received: number; reason: string | null; note: string | null; reported_at: string; decided_at: string | null; decided_by_name: string | null;
  branch_name: string; receiving_notes: string | null; driver_name: string | null; value_h: number | null;
}
export interface Shortages { waiting: ShortRow[]; explained: ShortRow[]; by_reason: { reason: string; paid_by: ShortPaidBy; items: number; units: number; value_h: number; unpriced: number }[]; days: number }
// Who bears the cost: loading and driver mistakes the warehouse or factory, the rest the branch (src/shortreasons.js).
export type ShortPaidBy = 'DEPARTMENT' | 'BRANCH';
export const SHORT_PAID: Record<ShortPaidBy, string> = { DEPARTMENT: 'Warehouse or factory pays', BRANCH: 'Branch pays' };
export const shortLabel = (k: string | null) => SHORT_REASON[k ?? ''] ?? 'No reason yet';
// The items still without a reason, one group per order (as the website's cards).
export function shortByOrder(rows: ShortRow[]): { order_id: number; branch_name: string; order_date: string; receiving_notes: string | null; items: ShortRow[] }[] {
  const out = new Map<number, { order_id: number; branch_name: string; order_date: string; receiving_notes: string | null; items: ShortRow[] }>();
  for (const r of rows) {
    if (!out.has(r.order_id)) out.set(r.order_id, { order_id: r.order_id, branch_name: r.branch_name, order_date: r.order_date, receiving_notes: r.receiving_notes, items: [] });
    out.get(r.order_id)!.items.push(r);
  }
  return [...out.values()];
}
// What goes to PUT /api/short-deliveries/:order — only the items given a reason (the rest can be saved later).
export const shortAnswers = (items: ShortRow[], why: Record<number, string>, note: Record<number, string>) =>
  items.filter((r) => why[r.item_id]).map((r) => ({ item_id: r.item_id, reason: why[r.item_id], note: (note[r.item_id] ?? '').trim() }));

// Returns from a branch to the warehouse or factory: the branch sends with a reason and photos, the manager confirms what arrived.
export const RETURN_REASON: Record<string, string> = { NOT_NEEDED: 'Not needed', WRONG_ITEM: 'Wrong item', DAMAGED: 'Damaged', OTHER: 'Other' };
export const RETURN_STATE: Record<string, [string, Tone]> = { SENT: ['On its way', 'info'], RECEIVED: ['Received', 'ok'], REFUSED: ['Refused', 'bad'], CANCELLED: ['Cancelled', 'bad'] };
export interface ReturnLine { item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string; quantity: number; received_quantity: number | null }
export interface BranchReturn {
  id: number; branch_id: number; warehouse_id: number; status: string; reason: string; note: string | null; created_at: string; created_by_name: string;
  decided_at: string | null; decided_by_name: string | null; decide_note: string | null; branch_name: string; source_name: string; source_code: string;
  lines: ReturnLine[]; photo_ids: number[];
}
// A line of a received return that arrived in a different quantity than was sent.
export const returnShort = (l: ReturnLine) => l.received_quantity != null && l.received_quantity !== l.quantity;
// What the manager typed as arrived: empty means nothing arrived; whole numbers only.
export function readArrived(lines: ReturnLine[], v: Record<string, string>): { received: { item_id: number; quantity: number }[]; bad: number; units: number } {
  let bad = 0;
  const received = lines.map((l) => { const q = parseQty(v['q' + l.item_id] ?? String(l.quantity)); if (Number.isNaN(q)) bad++; return { item_id: l.item_id, quantity: Number.isNaN(q) ? 0 : q }; });
  return { received, bad, units: received.reduce((a, x) => a + x.quantity, 0) };
}

// Monthly stock counts of the branches (GET /api/branch-stock/count-board): who counted this month and who did not.
export interface CountBoard { month: string; branches: { id: number; branch_name: string; count_date: string | null; count_id: number | null; items: number | null; created_by_name: string | null }[]; counted: number; missing: number }
export const prevMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
export const nextMonth = (ym: string) => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };

// The website's screens that open natively, with their parameters: '#/orders/12' → the order page, and so on.
// Returns null for a screen that still opens the website.
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function ordersRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpExecArray | null;
  if (role === 'BRANCH') {
    if (path === '#/order') return { pathname: '/orders' };
    if (path === '#/order/new') return { pathname: '/orders/day', params: query.date ? { date: query.date, isNew: '1' } : { isNew: '1' } };
    if ((m = /^#\/order\/day\/(\d{4}-\d{2}-\d{2})$/.exec(path))) return { pathname: '/orders/day', params: { date: m[1] } };
    if (path === '#/order/urgent') return { pathname: '/orders/urgent' };
    if ((m = /^#\/order\/(\d+)$/.exec(path))) return { pathname: '/orders/[id]', params: { id: m[1], edit: '1' } };
    if (path === '#/receiving') return { pathname: '/orders/receiving' };
    if ((m = /^#\/receive\/(\d+)$/.exec(path))) return { pathname: '/orders/receive/[id]', params: { id: m[1] } };
  }
  if (role === 'BRANCH' || role === 'WAREHOUSE_MANAGER') {
    if (path === '#/orders') return { pathname: '/orders/list', params: query };
    if ((m = /^#\/orders\/(\d+)$/.exec(path))) return { pathname: '/orders/[id]', params: { id: m[1] } };
  }
  if (role === 'WAREHOUSE_MANAGER' && path === '#/picking') return { pathname: '/orders/picking', params: query };
  if (role === 'WAREHOUSE_MANAGER' && path === '#/short-deliveries') return { pathname: '/orders/short' };
  if (role === 'WAREHOUSE_MANAGER' && path === '#/returns') return { pathname: '/orders/returns' };
  return null;
}
