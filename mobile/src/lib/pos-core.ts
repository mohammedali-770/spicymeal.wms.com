// The branch POS till, the parts that decide money and what is sent: basket sums, VAT, the PIN check, the order
// and shift records the server expects (spicymeal-wms/src/pos.js), and the outbox of records waiting for a signal.
// Pure logic with the storage passed in, so it can be tested without an iPad (npm test).

// ── what GET /api/pos/bootstrap returns ──
export interface PosSize { price_id: string | null; size: string | null; price_h: number }
export interface PosItem { menu_item_id: string; name_en: string; name_ar: string | null; category_en: string | null; category_ar: string | null; sizes: PosSize[] }
export interface PosCashier { id: number; name: string; pin_salt: string; pin_hash: string }
export interface PosOpenShift { uuid: string; cashier_id: number; terminal_id: number; opened_at: string; opening_cash_h: number; training?: boolean }
export interface PosReissue {
  uuid: string; kind: 'invoice' | 'credit'; number: string; order_uuid: string | null; lines: { name: string; qty: number; unitPriceH: number }[]; discountH: number;
  paymentCode: string; issuedAt: string; creditFor: string | null; reason: string | null;
}
export interface PosZatcaBoot {
  env: string; ready: boolean; // ready: the office filled in the company's tax details
  seller: { vatNumber: string; crn: string; name: string; street: string; building: string; district: string; city: string; postalCode: string; industry: string };
  unit: { status: 'NONE' | 'COMPLIANCE' | 'READY'; cert: string | null };
  // the till's last invoice on the server, and the invoices ZATCA refused that the office wants issued again (missing on an older server)
  last?: { icv: number; hash: string } | null;
  reissue?: PosReissue[];
  // full tax invoices of sales to companies, made by the ERP: 'off' (or missing) until the office linked them (tax-core.ts)
  company?: 'off' | 'test' | 'real';
}
/** The company a full tax invoice is made for. env: the ZATCA environment at the sale, so a test sale never becomes a real invoice. */
export interface PosBuyer {
  name: string; vat_number: string; id_type: string; id_no: string; street: string; building: string; district: string; city: string; postal_code: string; env?: string;
}
// stage 5: extras on an item, kept in groups in the office, and the discount list (prices and amounts include VAT)
export interface PosAddon { id: number; name_en: string; name_ar: string | null; price_h: number }
export interface PosAddonGroup { id: number; name_en: string; name_ar: string | null; min_pick: number; max_pick: number; addons: PosAddon[] }
export interface PosDiscount {
  id: number; name_en: string; name_ar: string | null; kind: 'PERCENT' | 'AMOUNT'; percent_bp: number | null; amount_h: number | null;
  min_spend_h: number; valid_from: string | null; valid_to: string | null; // Riyadh days
}
export interface PosBoot {
  zatca?: PosZatcaBoot;
  server_time?: string;
  // missing on a server older than stage 5, hence optional
  addon_groups?: PosAddonGroup[]; item_addons?: Record<string, number[]>; discounts?: PosDiscount[];
  terminal: { id: number; name: string; letter: string; training: boolean; branch_id: number; branch_name: string };
  last_seq: number; cashiers: PosCashier[]; open_shifts: PosOpenShift[]; vat_rate_bp: number;
  menu: { version: string; items: PosItem[] };
}

// ── what POST /api/pos/sync takes ──
export type OrderType = 'PICKUP' | 'DINE_IN' | 'DELIVERY' | 'CALL_CENTER' | 'APP' | 'AGGREGATOR';
export const ORDER_TYPES: OrderType[] = ['PICKUP', 'DINE_IN', 'DELIVERY', 'CALL_CENTER', 'APP', 'AGGREGATOR'];
export type Method = 'CASH' | 'CARD' | 'OTHER';
export interface PosLineAddon { name: string; name_ar?: string; price_h: number }
export interface PosLine { menu_item_id: string; price_id: string | null; name_en: string; name_ar: string | null; size: string | null; qty: number; unit_price_h: number; addons: PosLineAddon[]; total_h: number }
export interface PosPayment { method: Method; brand: string | null; amount_h: number; reference: string | null }
export interface PosOrder {
  uuid: string; seq: number; cashier_id: number; shift_uuid: string | null; order_type: OrderType; status: 'PAID' | 'VOIDED' | 'REFUNDED';
  created_at: string; customer_name: string | null; customer_phone: string | null; note: string | null;
  lines: PosLine[]; subtotal_h: number; discount_h: number; total_h: number; vat_h: number; payments: PosPayment[];
  discount_id?: number | null; discount_name?: string | null; discount_name_ar?: string | null; // the discount picked from the office list
  status_cashier_id?: number; status_reason?: string; status_at?: string;
  // ZATCA (kept on the iPad for the receipt; the server ignores them): the invoice of the sale and, once voided, its credit note
  zatca?: { number: string; qr: string; vat_h: number; total_h: number }; zatca_credit?: { number: string; qr: string; vat_h: number; total_h: number };
  refunds?: PosRefundKept[]; // money given back on this iPad (stage 6), kept so the till knows what is left to give back
  training?: boolean; // a practice sale made in training mode (stage 7): kept apart from real sales, never a tax invoice
  buyer?: PosBuyer; // a sale to a company: the ERP makes its full tax invoice, so this iPad signs nothing for it
}
/** Money given back for a whole sale or chosen items (stage 6). Sent on its own; the sale stays PAID. */
export interface PosRefund {
  uuid: string; order_uuid: string; number: string; cashier_id: number; shift_uuid: string | null; created_at: string; reason: string;
  lines: { line_seq: number; qty: number }[]; amount_h: number; vat_h: number; payments: { method: Method; amount_h: number }[];
  training?: boolean;
}
/** A refund as the iPad keeps it on its sale: with its credit note for the slip (the server ignores zatca). */
export type PosRefundKept = PosRefund & { zatca?: { number: string; qr: string; vat_h: number; total_h: number } };
/** A signed ZATCA invoice or credit note waiting to be sent (zatca-core.ts writes them). */
export interface PosInvoiceOut { uuid: string; kind: string; number: string; icv: number; hash: string; xml: string; order_uuid: string | null; replaces?: string }
export interface PosShift {
  uuid: string; cashier_id: number; opened_at: string; opening_cash_h: number;
  closed_at?: string; closed_cashier_id?: number; cash_counted_h?: number; note?: string | null;
  training?: boolean; // a practice shift (training mode): its sales never land on a real shift
}

// VAT is inside the menu prices: 15/115 of the total, rounded to the halala (the server checks the same sum).
/** VAT inside a total, the way the ZATCA invoice states it: taxable = total / 1.15 rounded, VAT = taxable x 15% rounded. */
export const vatOf = (totalH: number) => Math.round((Math.round((totalH * 100) / 115) * 15) / 100);
export const sar = (h: number) => (h / 100).toFixed(2);

// A basket line is one item in one size with its add-ons; the same item, size and add-ons tapped again adds to the quantity.
export interface BasketLine { key: string; item: PosItem; size: PosSize; qty: number; addons?: PosAddon[] }
export const lineKey = (item: PosItem, size: PosSize, addons: PosAddon[] = []) =>
  `${item.menu_item_id}|${size.price_id ?? size.size ?? ''}|${addons.map((a) => a.id).sort((x, y) => x - y).join(',')}`;
export function addToBasket(basket: BasketLine[], item: PosItem, size: PosSize, qty = 1, addons: PosAddon[] = []): BasketLine[] {
  const key = lineKey(item, size, addons);
  const have = basket.find((l) => l.key === key);
  if (have) return basket.map((l) => (l.key === key ? { ...l, qty: Math.min(999, l.qty + qty) } : l));
  return [...basket, { key, item, size, qty, addons }];
}
/** One unit of a basket line: the size's price and its add-ons. */
export const unitOf = (l: BasketLine) => l.size.price_h + (l.addons ?? []).reduce((s, a) => s + a.price_h, 0);

/** The add-on groups an item offers (in the office's order). */
export const groupsFor = (boot: Pick<PosBoot, 'addon_groups' | 'item_addons'> | null | undefined, item: PosItem): PosAddonGroup[] => {
  const ids = boot?.item_addons?.[item.menu_item_id] ?? [];
  return ids.map((id) => boot?.addon_groups?.find((g) => g.id === id)).filter((g): g is PosAddonGroup => !!g && g.addons.length > 0);
};
/** Whether the picked add-ons meet each group's least and most; returns the first group that does not, or null. */
export function pickProblem(groups: PosAddonGroup[], picked: PosAddon[]): { group: PosAddonGroup; need: 'more' | 'fewer' } | null {
  const ids = new Set(picked.map((a) => a.id));
  for (const g of groups) {
    const n = g.addons.filter((a) => ids.has(a.id)).length;
    if (n < g.min_pick) return { group: g, need: 'more' };
    if (g.max_pick && n > g.max_pick) return { group: g, need: 'fewer' };
  }
  return null;
}
/** Tapping an add-on: on or off; in a group of one (most 1) it replaces the one picked before. */
export function toggleAddon(group: PosAddonGroup, picked: PosAddon[], a: PosAddon): PosAddon[] {
  if (picked.some((x) => x.id === a.id)) return picked.filter((x) => x.id !== a.id);
  const inGroup = new Set(group.addons.map((x) => x.id));
  if (group.max_pick === 1) return [...picked.filter((x) => !inGroup.has(x.id)), a];
  if (group.max_pick && picked.filter((x) => inGroup.has(x.id)).length >= group.max_pick) return picked;
  return [...picked, a];
}

// ── discounts: one from the office list, worked out the same way as the server (spicymeal-wms/src/posmenu.js) ──
export function discountAmount(d: Pick<PosDiscount, 'kind' | 'percent_bp' | 'amount_h'> | null | undefined, subtotalH: number): number {
  if (!d || subtotalH <= 0) return 0;
  const v = d.kind === 'PERCENT' ? Math.round((subtotalH * (d.percent_bp ?? 0)) / 10000) : d.amount_h ?? 0;
  return Math.max(0, Math.min(subtotalH, v));
}
/** Riyadh's day for a time (the discount's days are Riyadh days). */
export const riyadhDay = (now: Date) => new Date(now.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
/** Why a discount cannot be given now, or null when it can. */
export function discountProblem(d: PosDiscount, subtotalH: number, now: Date): 'min_spend' | 'not_yet' | 'ended' | null {
  const day = riyadhDay(now);
  if (d.valid_from && day < d.valid_from) return 'not_yet';
  if (d.valid_to && day > d.valid_to) return 'ended';
  if (subtotalH < d.min_spend_h) return 'min_spend';
  return null;
}
export function setQty(basket: BasketLine[], key: string, qty: number): BasketLine[] {
  return qty <= 0 ? basket.filter((l) => l.key !== key) : basket.map((l) => (l.key === key ? { ...l, qty: Math.min(999, qty) } : l));
}
export function basketTotals(basket: BasketLine[], discountH = 0) {
  const subtotal = basket.reduce((s, l) => s + l.qty * unitOf(l), 0);
  const discount = Math.max(0, Math.min(discountH, subtotal));
  const total = subtotal - discount;
  return { subtotal_h: subtotal, discount_h: discount, total_h: total, vat_h: vatOf(total), items: basket.reduce((s, l) => s + l.qty, 0) };
}

// The cashier's PIN, checked on the iPad against the hash the server sent: sha256(salt + ':' + pin).
export const pinMatches = (c: PosCashier, pin: string) => /^\d{4}$/.test(pin) && sha256(`${c.pin_salt}:${pin}`) === c.pin_hash;

// A random id for each order and shift, so a batch sent twice is stored once.
export function uuid(rand: () => number = Math.random): string {
  const g = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (g?.randomUUID) return g.randomUUID();
  const h = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
  h[12] = '4';
  h[16] = '89ab'[Math.floor(rand() * 4)];
  return `${h.slice(0, 8).join('')}-${h.slice(8, 12).join('')}-${h.slice(12, 16).join('')}-${h.slice(16, 20).join('')}-${h.slice(20).join('')}`;
}

/** The order the server expects, from the basket and how it was paid. Payments must add up to the total. */
export function buildOrder(a: {
  basket: BasketLine[]; seq: number; cashierId: number; shiftUuid: string | null; orderType: OrderType; payments: PosPayment[];
  discount?: PosDiscount | null; customerName?: string | null; customerPhone?: string | null; note?: string | null; buyer?: PosBuyer | null; now?: Date; id?: string;
}): PosOrder {
  if (!a.basket.length) throw new Error('The basket is empty');
  const sub = basketTotals(a.basket).subtotal_h;
  const d = a.discount ?? null;
  if (d && discountProblem(d, sub, a.now ?? new Date())) throw new Error('This discount cannot be given on this order');
  const t = basketTotals(a.basket, discountAmount(d, sub));
  const paid = a.payments.reduce((s, p) => s + p.amount_h, 0);
  if (paid !== t.total_h) throw new Error('The payments do not add up to the total');
  const blank = (v?: string | null) => (v && v.trim() ? v.trim() : null);
  return {
    uuid: a.id ?? uuid(), seq: a.seq, cashier_id: a.cashierId, shift_uuid: a.shiftUuid, order_type: a.orderType, status: 'PAID',
    created_at: (a.now ?? new Date()).toISOString(),
    customer_name: blank(a.customerName) ?? blank(a.buyer?.name), customer_phone: blank(a.customerPhone), note: blank(a.note),
    lines: a.basket.map((l) => ({ menu_item_id: l.item.menu_item_id, price_id: l.size.price_id, name_en: l.item.name_en, name_ar: l.item.name_ar,
      size: l.size.size, qty: l.qty, unit_price_h: l.size.price_h,
      addons: (l.addons ?? []).map((x) => ({ name: x.name_en, ...(x.name_ar ? { name_ar: x.name_ar } : {}), price_h: x.price_h })), total_h: l.qty * unitOf(l) })),
    subtotal_h: t.subtotal_h, discount_h: t.discount_h, total_h: t.total_h, vat_h: t.vat_h,
    ...(t.discount_h && d ? { discount_id: d.id, discount_name: d.name_en, discount_name_ar: d.name_ar } : {}),
    payments: a.payments.filter((p) => p.amount_h > 0),
    ...(a.buyer ? { buyer: a.buyer } : {}),
  };
}

/** Cash handed over and the change to give back; with card the whole total goes on the card. */
export function cashPayment(totalH: number, tenderedH: number): { payment: PosPayment; change_h: number } | null {
  if (!Number.isInteger(tenderedH) || tenderedH < totalH) return null;
  return { payment: { method: 'CASH', brand: null, amount_h: totalH, reference: null }, change_h: tenderedH - totalH };
}

/** "12.5" typed on the till → 1250 halalas; null when it is not an amount. */
export function parseSar(text: string): number | null {
  const v = String(text).trim().replace(',', '.').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}

// ── the outbox: orders and shifts kept on the iPad until the server has them ──
// ── refunds (stage 6) ──
/** The business day of a moment: 04:00 to 04:00 Riyadh time (LazyWait's cut-off), i.e. from 01:00 UTC. */
export const businessDay = (iso: string) => new Date(Date.parse(iso) - 3600e3).toISOString().slice(0, 10);
/** The money for items worth `gross` (prices with VAT) of a sale: the same share of its discount comes off. Worked out on the
 *  running sum of everything given back, so refunds in parts add up exactly to the sale's total (the server does the same). */
export const refundShare = (gross: number, subtotal: number, total: number) =>
  gross >= subtotal ? total : subtotal > 0 ? Math.round((gross * total) / subtotal) : 0;
const lineUnit = (l: PosLine) => l.total_h / l.qty; // qty x (price + add-ons), so a whole number of halalas

/** How many of each line (by its number, 1 = the first) were already given back. */
export function refundedQty(o: PosOrder): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of o.refunds ?? []) for (const l of r.lines) m.set(l.line_seq, (m.get(l.line_seq) ?? 0) + l.qty);
  return m;
}
/** The sale with every refund of it that waits in the outbox, in case the iPad stopped between queueing a refund and saving
 *  the sale (so the same items can never be given back twice). */
export function withQueuedRefunds(o: PosOrder, queued: PosRefund[] | undefined): PosOrder {
  const have = new Set((o.refunds ?? []).map((r) => r.uuid));
  const missing = (queued ?? []).filter((r) => r.order_uuid === o.uuid && !have.has(r.uuid));
  return missing.length ? { ...o, refunds: [...(o.refunds ?? []), ...missing] } : o;
}
/** What is still to give back of each line. */
export const leftToRefund = (o: PosOrder) => { const back = refundedQty(o); return o.lines.map((l, i) => l.qty - (back.get(i + 1) ?? 0)); };

/** Whether this sale can be refunded on the till now: a paid sale of today's business day with something left. */
export function refundProblem(o: PosOrder, now: Date): 'voided' | 'other_day' | 'all_back' | null {
  if (o.status !== 'PAID') return 'voided';
  if (businessDay(o.created_at) !== businessDay(now.toISOString())) return 'other_day';
  if (leftToRefund(o).every((q) => q <= 0)) return 'all_back';
  return null;
}

const BACK_ORDER: Method[] = ['CASH', 'CARD', 'OTHER'];
/** The refund of the picked quantities (by line number): its lines, gross, amount (less the discount's share), VAT and the money
 *  going back the way it was paid: cash from the drawer first, then card (on the card machine), then other, each kind never more
 *  than the sale took of it less earlier refunds. Null when nothing is picked or a pick is more than what is left. */
export function refundPlan(o: PosOrder, picks: Record<number, number>) {
  const left = leftToRefund(o);
  const back = refundedQty(o);
  const lines: { line_seq: number; qty: number }[] = [];
  let gross = 0;
  for (const [k, q] of Object.entries(picks)) {
    const seq = Number(k);
    if (!q) continue;
    if (!Number.isInteger(q) || q < 0 || seq < 1 || seq > o.lines.length || q > left[seq - 1]) return null;
    lines.push({ line_seq: seq, qty: q });
    gross += q * lineUnit(o.lines[seq - 1]);
  }
  if (!lines.length) return null;
  lines.sort((a, b) => a.line_seq - b.line_seq);
  const before = o.lines.reduce((s, l, i) => s + (back.get(i + 1) ?? 0) * lineUnit(l), 0);
  const amount = refundShare(before + gross, o.subtotal_h, o.total_h) - refundShare(before, o.subtotal_h, o.total_h);
  const given = new Map<Method, number>();
  for (const r of o.refunds ?? []) for (const p of r.payments) given.set(p.method, (given.get(p.method) ?? 0) + p.amount_h);
  const payments: { method: Method; amount_h: number }[] = [];
  let rest = amount;
  for (const m of BACK_ORDER) {
    const paid = o.payments.filter((p) => p.method === m).reduce((s, p) => s + p.amount_h, 0);
    const take = Math.min(rest, paid - (given.get(m) ?? 0));
    if (take > 0) { payments.push({ method: m, amount_h: take }); rest -= take; }
  }
  if (rest > 0) return null; // cannot happen: refunds never add up to more than the sale
  return { lines, gross_h: gross, amount_h: amount, vat_h: vatOf(amount), payments };
}

/** The sale as the refund's credit note sees it: only the lines and quantities given back, less their share of the discount. */
export function refundAsOrder(o: PosOrder, r: Pick<PosRefund, 'lines' | 'amount_h' | 'payments'>): PosOrder {
  const lines = r.lines.map((x) => { const l = o.lines[x.line_seq - 1]; return { ...l, qty: x.qty, total_h: x.qty * lineUnit(l) }; });
  const subtotal = lines.reduce((s, l) => s + l.total_h, 0);
  return { ...o, lines, subtotal_h: subtotal, discount_h: subtotal - r.amount_h, total_h: r.amount_h, vat_h: vatOf(r.amount_h),
    payments: r.payments.map((p) => ({ method: p.method, brand: null, amount_h: p.amount_h, reference: null })) };
}

// Each record is kept by its uuid, latest version wins (a shift opened offline and closed offline is one record).
// invoices is missing in an outbox saved before ZATCA was added, hence optional
export interface Outbox { shifts: PosShift[]; orders: PosOrder[]; refunds?: PosRefund[]; invoices?: PosInvoiceOut[]; refused: { kind: Kind; uuid: string; label: string; error: string; at: string }[] }
type Kind = 'shift' | 'order' | 'refund' | 'invoice';
export const emptyOutbox = (): Outbox => ({ shifts: [], orders: [], refused: [] });
export interface OutboxStore { get(): Promise<Outbox>; set(o: Outbox): Promise<void> }

// Every change to the outbox reads it, changes it and writes it back. These run one after another per store, so a sale
// saved while a sync is finishing cannot be overwritten by the sync's older copy.
const queues = new WeakMap<OutboxStore, Promise<unknown>>();
export function updateOutbox(store: OutboxStore, change: (o: Outbox) => Outbox): Promise<Outbox> {
  const run = (queues.get(store) ?? Promise.resolve()).catch(() => undefined).then(async () => {
    const next = change(await store.get());
    await store.set(next);
    return next;
  });
  queues.set(store, run);
  return run;
}

export function putShift(store: OutboxStore, s: PosShift) {
  return updateOutbox(store, (o) => ({ ...o, shifts: [...o.shifts.filter((x) => x.uuid !== s.uuid), s] }));
}
export function putOrder(store: OutboxStore, ord: PosOrder) {
  return updateOutbox(store, (o) => ({ ...o, orders: [...o.orders.filter((x) => x.uuid !== ord.uuid), ord] }));
}
export function putRefund(store: OutboxStore, r: PosRefund) {
  return updateOutbox(store, (o) => ({ ...o, refunds: [...(o.refunds ?? []).filter((x) => x.uuid !== r.uuid), r] }));
}
export function putInvoice(store: OutboxStore, inv: PosInvoiceOut) {
  return updateOutbox(store, (o) => ({ ...o, invoices: [...(o.invoices ?? []).filter((x) => x.uuid !== inv.uuid), inv] }));
}
/** How many records wait to be sent. */
export const waitingCount = (o: Outbox) => o.shifts.length + o.orders.length + (o.refunds?.length ?? 0) + (o.invoices?.length ?? 0);

export interface SyncAnswer { accepted: { kind: Kind; uuid: string; result: string }[]; rejected: { kind: Kind; uuid: string; error: string }[]; last_seq: number }
export type SyncSend = (body: { shifts: PosShift[]; orders: PosOrder[]; refunds?: PosRefund[]; invoices?: PosInvoiceOut[] }) => Promise<SyncAnswer>;
const MAX_BATCH = 500;

/** Sends what is waiting (shifts first, as the server wants, then orders, then their invoices). Records the server
 *  took or refused leave the outbox, unless they were changed while the batch was on its way (then the newer version
 *  waits for the next sync). A refused record is kept in "refused" so the branch can see it. No signal: everything stays. */
export async function syncOutbox(store: OutboxStore, send: SyncSend, now = new Date()): Promise<{ sent: number; refused: number; left: number; last_seq: number | null }> {
  const o = await store.get();
  const shifts = o.shifts.slice(0, MAX_BATCH);
  // a sale's local refunds stay on the iPad: the server takes the refunds as their own records
  const orders = o.orders.slice(0, Math.max(0, MAX_BATCH - shifts.length)).map(({ refunds: _r, ...x }) => x as PosOrder);
  const refunds = (o.refunds ?? []).slice(0, Math.max(0, MAX_BATCH - shifts.length - orders.length));
  const invoices = (o.invoices ?? []).slice(0, Math.max(0, MAX_BATCH - shifts.length - orders.length - refunds.length));
  if (!shifts.length && !orders.length && !refunds.length && !invoices.length) return { sent: 0, refused: 0, left: 0, last_seq: null };
  const r = await send({ shifts, orders, ...(refunds.length ? { refunds } : {}), ...(invoices.length ? { invoices } : {}) });
  const sent = new Map<string, string>([
    ...shifts.map((x) => [`shift:${x.uuid}`, JSON.stringify(x)] as const),
    ...o.orders.slice(0, orders.length).map((x) => [`order:${x.uuid}`, JSON.stringify(x)] as const),
    ...refunds.map((x) => [`refund:${x.uuid}`, JSON.stringify(x)] as const),
    ...invoices.map((x) => [`invoice:${x.uuid}`, JSON.stringify(x)] as const),
  ]);
  const done = new Set([...r.accepted, ...r.rejected].map((x) => `${x.kind}:${x.uuid}`));
  const keep = (kind: Kind) => (x: { uuid: string }) => !(done.has(`${kind}:${x.uuid}`) && sent.get(`${kind}:${x.uuid}`) === JSON.stringify(x));
  const label = (x: { kind: Kind; uuid: string }) => x.kind === 'order' ? `#${o.orders.find((y) => y.uuid === x.uuid)?.seq ?? '?'}`
    : x.kind === 'refund' ? `refund ${(o.refunds ?? []).find((y) => y.uuid === x.uuid)?.number ?? '?'}`
    : x.kind === 'invoice' ? `ZATCA ${(o.invoices ?? []).find((y) => y.uuid === x.uuid)?.number ?? '?'}` : 'shift';
  const refused = r.rejected.map((x) => ({ kind: x.kind, uuid: x.uuid, error: x.error, at: now.toISOString(), label: label(x) }));
  const next = await updateOutbox(store, (cur) => ({ shifts: cur.shifts.filter(keep('shift')), orders: cur.orders.filter(keep('order')),
    refunds: (cur.refunds ?? []).filter(keep('refund')), invoices: (cur.invoices ?? []).filter(keep('invoice')), refused: [...refused, ...cur.refused].slice(0, 50) }));
  return { sent: r.accepted.length, refused: r.rejected.length, left: waitingCount(next), last_seq: r.last_seq };
}

/** The cashier's open shift: one kept on this iPad (open, not yet closed), else one the server says is open.
 *  A shift this iPad opened counts only while it is still waiting to be sent or the server still lists it as open,
 *  so a shift the cashier closed on another till is not resumed here. In training mode only a practice shift counts,
 *  out of it only a real one. */
export function openShiftFor(cashierId: number, local: PosShift[], server: PosOpenShift[], waiting: Set<string> = new Set(), training = false): PosShift | null {
  local = local.filter((s) => !!s.training === training);
  server = server.filter((s) => !!s.training === training);
  const mine = local.filter((s) => s.cashier_id === cashierId);
  const openOnServer = new Set(server.map((s) => s.uuid));
  const localOpen = mine.find((s) => !s.closed_at && (waiting.has(s.uuid) || openOnServer.has(s.uuid)));
  if (localOpen) return localOpen;
  const closedHere = new Set(mine.filter((s) => s.closed_at).map((s) => s.uuid));
  const srv = server.find((s) => s.cashier_id === cashierId && !closedHere.has(s.uuid));
  return srv ? { uuid: srv.uuid, cashier_id: srv.cashier_id, opened_at: srv.opened_at, opening_cash_h: srv.opening_cash_h, ...(training ? { training: true } : {}) } : null;
}

/** Categories of the menu in the order they come, with their items. */
export function categories(items: PosItem[], lang: 'en' | 'ar'): { name: string; items: PosItem[] }[] {
  const out = new Map<string, PosItem[]>();
  for (const i of items) {
    const n = (lang === 'ar' ? i.category_ar || i.category_en : i.category_en || i.category_ar) || '—';
    out.set(n, [...(out.get(n) ?? []), i]);
  }
  return [...out].map(([name, list]) => ({ name, items: list }));
}
export const itemName = (i: { name_en: string; name_ar: string | null }, lang: 'en' | 'ar') => (lang === 'ar' && i.name_ar ? i.name_ar : i.name_en);

// SHA-256 in plain TypeScript, so the till can check a cashier's PIN with no signal and no native module.
// Returns the hash of the UTF-8 text as 64 lowercase hex characters (the same as Node's crypto).

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    let c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else { out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63)); }
  }
  return Uint8Array.from(out);
}

export function sha256(text: string): string {
  const msg = utf8(text);
  const bitLen = msg.length * 8;
  const total = ((msg.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg);
  buf[msg.length] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor(bitLen / 0x100000000));
  dv.setUint32(total - 4, bitLen >>> 0);
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  return Array.from(h, (x) => x.toString(16).padStart(8, '0')).join('');
}
