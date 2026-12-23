// Quotation requests to suppliers on WhatsApp and "Item Suppliers", who sells each item (the website's
// public/quotes.js). The warehouse or factory manager asks; the administrator only looks. Pure functions only,
// so they can be tested without a phone.
import type { NativeRoute } from './orders-core';

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';
export type QuoteStatus = 'OPEN' | 'QUOTED' | 'ORDERED' | 'CLOSED';
export const QT_STATE: Record<QuoteStatus, [string, Tone]> = {
  OPEN: ['Waiting for a price', 'info'], QUOTED: ['Price received', 'gold'], ORDERED: ['Ordered', 'ok'], CLOSED: ['Closed', 'bad'],
};
export type QuoteTab = 'open' | 'ordered' | 'closed';
export const QUOTE_TABS: [QuoteTab, string, string][] = [['open', 'Open', 'OPEN,QUOTED'], ['ordered', 'Ordered', 'ORDERED'], ['closed', 'Closed', 'CLOSED']];

const QT_SEND: Record<string, string> = {
  QUEUED: 'Being sent', SENT: 'Sent', FAILED: 'Not sent', SKIPPED: 'Not sent', BY_HAND: 'Send it from your phone', SENT_BY_HAND: 'Sent from a phone', RECEIVED: '',
};
// What happened to a message: Being sent, Sent, Delivered, Read, Not sent…
export const qtSendText = (status: string | null | undefined, delivery?: string | null) =>
  (status === 'SENT' && ({ delivered: 'Delivered', read: 'Read' } as Record<string, string>)[delivery ?? '']) || QT_SEND[status ?? ''] || '';
export const sendBad = (status: string | null | undefined) => status === 'FAILED' || status === 'BY_HAND';

export interface QuoteRow {
  id: number; number: string; status: QuoteStatus; created_at: string; quoted_at: string | null; po_id: number | null; supplier_name: string;
  source_code: string; source_name: string; created_by_name: string; send_status: string | null; delivery: string | null; replies: number; items: string[];
}
export interface QuoteLine {
  item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; quantity: number | null; unit_price_h: number | null;
  last_price_h: number | null; others: { id: number; quoted_at: string; supplier_name: string; unit_price_h: number }[];
}
export interface QuoteMsg {
  id: number; direction: 'IN' | 'OUT'; status: string; delivery: string | null; phone: string | null; body: string | null; last_error: string | null;
  media_mime: string | null; media_name: string | null; media_error: string | null; has_file: boolean; created_at: string; sent_at: string | null; user_name: string | null; link: string | null;
}
export interface Quote extends Omit<QuoteRow, 'items' | 'send_status' | 'delivery' | 'replies'> {
  supplier_id: number; contact_name: string | null; whatsapp: string | null; po_number: string | null; lead_days: number | null; valid_until: string | null;
  quote_note: string | null; close_reason: string | null; can_reply: boolean; lines: QuoteLine[]; messages: QuoteMsg[];
}
export interface ItemSupplier { supplier_id: number; supplier_name: string; whatsapp: string | null; contact_name: string | null }
export interface SupItem {
  id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; category: string; source_code: string; source_name: string;
  last_bought_from: string | null; suppliers: ItemSupplier[];
}
export interface SupContact { id: number; supplier_name: string; contact_name: string | null; whatsapp: string | null; phone: string | null; items: number }
export interface ItemSuppliers { items: SupItem[]; suppliers: SupContact[] }

// What the manager may do with a request, by its state (QuoteDetail on the website).
export function quoteActions(q: Pick<Quote, 'status' | 'po_id' | 'messages' | 'can_reply'>, role: string | undefined) {
  const mgr = role === 'WAREHOUSE_MANAGER', live = q.status === 'OPEN' || q.status === 'QUOTED';
  const first = q.messages.find((m) => m.direction === 'OUT');
  return {
    close: mgr && live,
    price: mgr && live,
    order: mgr && q.status === 'QUOTED',
    byHand: mgr && live && !!first?.link ? first.link : null,
    reply: mgr && q.can_reply && q.status !== 'CLOSED',
  };
}
// The note at the top of a request.
export function quoteNote(q: Pick<Quote, 'status' | 'messages'>): { phrase: string; tone: Tone } | null {
  const first = q.messages.find((m) => m.direction === 'OUT');
  if (first?.status === 'FAILED') return { phrase: 'WhatsApp did not send this message.', tone: 'bad' };
  if (first?.status === 'BY_HAND') return { phrase: 'The company WhatsApp is not connected for quotation requests yet, so send this message from your own phone. The supplier’s answer comes to your phone too.', tone: 'warn' };
  if (q.status === 'CLOSED') return { phrase: 'Closed', tone: 'plain' };
  return null;
}

// ── Asking for a quotation ──
export interface AskLine { key: number; item: string; qty: string }
// The lines being asked for, and who gets a message: each supplier gets one message with the items they sell.
// `off` holds suppliers the manager unticked; suppliers without a WhatsApp number cannot be asked.
export function readAsk(lines: AskLine[], items: SupItem[], off: Set<number>) {
  const byId = new Map(items.map((i) => [String(i.id), i]));
  const out: { item_id: number; quantity: number | null; it: SupItem }[] = [];
  let bad = 0, noSupplier = 0;
  for (const l of lines) {
    const q = l.qty.trim();
    if (!l.item && !q) continue;
    const it = byId.get(l.item);
    if (!it || (q && !/^\d+$/.test(q)) || out.some((x) => x.item_id === it.id)) { bad++; continue; }
    if (!it.suppliers.length) { noSupplier++; bad++; continue; }
    out.push({ item_id: it.id, quantity: q ? Number(q) || null : null, it });
  }
  const sup = new Map<number, ItemSupplier & { items: string[] }>();
  for (const l of out) for (const s of l.it.suppliers) {
    if (!sup.has(s.supplier_id)) sup.set(s.supplier_id, { ...s, items: [] });
    sup.get(s.supplier_id)!.items.push(l.it.item_name);
  }
  const suppliers = [...sup.values()];
  const to = suppliers.filter((s) => s.whatsapp && !off.has(s.supplier_id));
  const left = out.filter((l) => !to.some((s) => l.it.suppliers.some((x) => x.supplier_id === s.supplier_id)));
  return { lines: out, bad, noSupplier, suppliers, to, left, ok: !bad && out.length > 0 && to.length > 0 && !left.length };
}
// When the page opens from "Suggested orders", only that supplier stays ticked.
export function onlyThis(suppliers: { supplier_id: number }[], only: number): Set<number> {
  return only && suppliers.some((s) => s.supplier_id === only) ? new Set(suppliers.filter((s) => s.supplier_id !== only).map((s) => s.supplier_id)) : new Set();
}

// ── The supplier's price ──
// Prices typed per item ('' = no price), plus delivery days and how long the price holds.
export function priceProblem(prices: Record<string, string>, lead: string): string | null {
  for (const v of Object.values(prices)) { const x = v.trim().replace(/,/g, ''); if (x && !/^\d+(\.\d{1,2})?$/.test(x)) return 'Enter prices like 12.50'; }
  if (lead.trim() && !/^\d+$/.test(lead.trim())) return 'Delivery days must be a whole number';
  return null;
}
export function priceBody(lines: Pick<QuoteLine, 'item_id'>[], v: Record<string, string>) {
  return {
    lines: lines.map((l) => ({ item_id: l.item_id, unit_price: (v['p' + l.item_id] ?? '').trim().replace(/,/g, '') })),
    lead_days: (v.lead ?? '').trim(), valid_until: v.until || null, quote_note: v.qn ?? '',
  };
}
// A purchase order filled in from the quoted prices: only lines with a price.
export function poFromQuote(q: Pick<Quote, 'lines'>) {
  return q.lines.filter((l) => l.unit_price_h != null).map((l) => ({ item: String(l.item_id), qty: l.quantity ? String(l.quantity) : '', price_h: l.unit_price_h as number }));
}

// ── Who sells what ──
export interface SupDraft { key: number; name: string; wa: string; contact: string }
export function filterSupItems(items: SupItem[], q: string, onlyNone: boolean) {
  const s = q.trim().toLowerCase();
  return items.filter((i) => (!onlyNone || !i.suppliers.length)
    && (!s || [i.item_code, i.item_name, i.item_name_ar ?? '', ...i.suppliers.map((x) => x.supplier_name)].join(' ').toLowerCase().includes(s)));
}
export const waText = (p: string | null | undefined) => (p ? '+' + p : '');
// The Excel the website downloads, as CSV rows.
export function supRows(items: SupItem[]): (string | number)[][] {
  return [['Item code', 'Item', 'Supplier', 'WhatsApp number', 'Contact person'],
    ...items.flatMap((i) => (i.suppliers.length ? i.suppliers : [null]).map((s) => [i.item_code, i.item_name, s?.supplier_name ?? '', waText(s?.whatsapp), s?.contact_name ?? '']))];
}
export const SUP_IMPORT_FIELDS: Record<string, string[]> = {
  item_code: ['Item code', 'Code', 'كود الصنف', 'رمز الصنف'], supplier_name: ['Supplier', 'Supplier name', 'المورد', 'اسم المورد'],
  whatsapp: ['WhatsApp number', 'WhatsApp', 'Mobile', 'Phone', 'رقم الواتساب', 'واتساب', 'الجوال'], contact_name: ['Contact person', 'Contact', 'الشخص المسؤول', 'جهة الاتصال'],
};
// The rows of an uploaded sheet, once its columns are known; rows without a supplier are left out.
export function supImportRows(rows: string[][], header: number, map: Record<string, number | ''>) {
  const at = (r: string[], k: string) => (map[k] === '' || map[k] === undefined ? '' : String(r[map[k] as number] ?? '').trim());
  return rows.slice(header + 1).map((r, i) => ({ row: header + 2 + i, item_code: at(r, 'item_code'), supplier_name: at(r, 'supplier_name'), whatsapp: at(r, 'whatsapp'), contact_name: at(r, 'contact_name') }))
    .filter((r) => r.supplier_name);
}

// Website links → app screens.
export function quotesRoute(href: string, role: string | undefined): NativeRoute | null {
  if (role !== 'WAREHOUSE_MANAGER' && role !== 'ADMIN') return null;
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpExecArray | null;
  if (path === '#/quotes') return { pathname: '/quotes', params: query };
  if (path === '#/quotes/new' && role === 'WAREHOUSE_MANAGER') return { pathname: '/quotes/new', params: query };
  if ((m = /^#\/quotes\/(\d+)$/.exec(path))) return { pathname: '/quotes/[id]', params: { id: m[1] } };
  if (path === '#/item-suppliers') return { pathname: '/quotes/suppliers', params: query };
  return null;
}
