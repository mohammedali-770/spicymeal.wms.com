// Purchasing: purchase orders, supplier receiving, supplier invoices and the statement check (the website's
// purchasing.js and finance.js). Pure functions only, so they can be tested without a phone.

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';

// ── Purchase orders (GET /api/po, /api/po/:id, /api/po/hints, /api/po/suggestions) ──
export type PoStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CLOSED' | 'REJECTED' | 'CANCELLED';
export const PO_STATE: Record<PoStatus, [string, Tone]> = {
  DRAFT: ['Draft', 'plain'], PENDING_APPROVAL: ['Waiting for approval', 'info'], APPROVED: ['Approved', 'gold'], PARTIALLY_RECEIVED: ['Partly delivered', 'warn'],
  RECEIVED: ['Delivered', 'ok'], CLOSED: ['Closed', 'ok'], REJECTED: ['Rejected', 'bad'], CANCELLED: ['Cancelled', 'bad'],
};
export type PoTab = 'open' | 'done' | 'stopped';
export const PO_TABS: [PoTab, string, string][] = [
  ['open', 'Open', 'DRAFT,PENDING_APPROVAL,APPROVED,PARTIALLY_RECEIVED'], ['done', 'Delivered', 'RECEIVED,CLOSED'], ['stopped', 'Rejected / cancelled', 'REJECTED,CANCELLED'],
];
export interface PoRow {
  id: number; number: string; status: PoStatus; order_date: string; expected_date: string | null; total_h: number; placed_at: string | null; sent_at: string | null;
  supplier_name: string; source_name: string; source_code: string; created_by_name: string; lines: number; ordered_qty: number; received_qty: number;
}
export interface PoLine { item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; quantity: number; unit_price_h: number; received: number }
export interface Po extends Omit<PoRow, 'lines' | 'ordered_qty' | 'received_qty'> {
  supplier_id: number; notes: string | null; approved_at: string | null; approved_by_name: string | null; rejected_at: string | null; rejected_by_name: string | null;
  reject_reason: string | null; close_reason: string | null; supplier_phone: string | null; supplier_contact: string | null; approval_limit_h: number;
  lines: PoLine[]; receipts: { id: number; received_date: string; invoice_no: string | null; received_by_name: string; units: number }[];
}
export interface HintItem { id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string; category: string; last_price_h: number | null; cost_h: number | null }
export interface Hints { items: HintItem[]; suppliers: { id: number; supplier_name: string }[]; settings: { approval_limit_h: number; lead_days: number; cover_days: number } }
export interface SugLine { item_id: number; item_code: string; item_name: string; item_name_ar: string | null; stock: number; on_order: number; daily: number; days_left: number | null; suggested: number; price_h: number | null }
export interface Suggestions { lead_days: number; cover_days: number; groups: { supplier_id: number | null; supplier_name: string | null; lines: SugLine[]; total_h: number }[] }

// Orders above the limit: the CFO approves them, and the administrator may too (rule of 28 Dec 2026).
export const canApprovePo = (role?: string) => role === 'CFO' || role === 'ADMIN';
// What the manager may do with an order, by its state (PODetail on the website).
export function poActions(po: Pick<Po, 'status' | 'sent_at' | 'receipts'>, role: string | undefined) {
  const mgr = role === 'WAREHOUSE_MANAGER';
  const canReceive = mgr && (po.status === 'APPROVED' || po.status === 'PARTIALLY_RECEIVED');
  return {
    edit: mgr && po.status === 'DRAFT',
    receive: canReceive,
    sent: canReceive && !po.sent_at,
    cancel: mgr && ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(po.status) && !po.receipts.length,
    close: mgr && po.status === 'PARTIALLY_RECEIVED',
    decide: canApprovePo(role) && po.status === 'PENDING_APPROVAL',
  };
}
// The note at the top of an order.
export function poNote(po: Pick<Po, 'status' | 'total_h' | 'approval_limit_h' | 'sent_at' | 'close_reason'>, role: string | undefined): { phrase: string; tone: Tone } | null {
  if (po.status === 'PENDING_APPROVAL') {
    const who = canApprovePo(role) ? 'Waiting for your approval' : 'Waiting for the CFO';
    return { phrase: who + (po.total_h > po.approval_limit_h ? ': the total is above SAR {limit}.' : ': together with other orders placed with this supplier today, the total is above SAR {limit}.'), tone: 'warn' };
  }
  if (po.status === 'APPROVED' && role === 'WAREHOUSE_MANAGER') {
    return { phrase: po.sent_at ? 'Sent to the supplier {at}. When the goods arrive, press Receive delivery.' : 'Approved. Share it with the supplier, then mark it as sent. When the goods arrive, press Receive delivery.', tone: 'ok' };
  }
  if ((po.status === 'CANCELLED' || po.status === 'CLOSED') && po.close_reason) return { phrase: po.status === 'CLOSED' ? 'Closed with items not delivered: {reason}' : 'Cancelled: {reason}', tone: 'plain' };
  return null;
}

// Money: "12.5" or "1,234.50" → halalas; '' → null; anything else → NaN.
export function parseSar(s: string): number | null {
  const v = s.trim().replace(/,/g, '');
  if (v === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(v) ? Math.round(Number(v) * 100) : NaN;
}
export const sarIn = (h: number | null | undefined) => (h == null ? '' : (h / 100).toFixed(2));

// Lines of a purchase order being written: empty lines are skipped; a half-filled one is wrong.
export interface PoDraftLine { key: number; item: string; qty: string; price: string }
export function readPoLines(lines: PoDraftLine[]) {
  let bad = 0, total = 0;
  const out: { item_id: number; quantity: number; unit_price: string }[] = [];
  for (const l of lines) {
    const q = l.qty.trim(), p = parseSar(l.price);
    if (!l.item && !q) continue;
    if (!l.item || !/^\d+$/.test(q) || Number(q) <= 0 || p === null || Number.isNaN(p)) { bad++; continue; }
    out.push({ item_id: Number(l.item), quantity: Number(q), unit_price: l.price.trim().replace(/,/g, '') });
    total += Number(q) * p;
  }
  return { lines: out, bad, total };
}

// Goods arriving (against an order or not): quantity, price, and optional expiry, supplier batch and weight.
export interface InLine { key: number; item: string; qty: string; price: string; expiry: string; lot: string; kg: string }
export function readInLines(lines: InLine[], o: { priceRequired?: boolean; left?: Record<string, number>; poPrice?: Record<string, number> } = {}) {
  let bad = 0, over = 0, priceUp = 0, units = 0;
  const out: { item_id: number; quantity: number; unit_price: string | null; expiry_date: string | null; supplier_lot: string | null; weight_kg: string | null }[] = [];
  for (const l of lines) {
    const q = l.qty.trim(), p = parseSar(l.price), kg = l.kg.trim().replace(/,/g, '');
    if (!l.item && !q && !l.price.trim()) continue;
    if (!q || q === '0') { if (o.left) continue; } // against an order, an item left at 0 did not arrive
    const qOk = /^\d+$/.test(q) && Number(q) > 0;
    const pOk = o.priceRequired ? p !== null && !Number.isNaN(p) : !Number.isNaN(p);
    const kgOk = kg === '' || /^\d+(\.\d{1,3})?$/.test(kg);
    if (!l.item || !qOk || !pOk || !kgOk) { bad++; continue; }
    const n = Number(q);
    out.push({ item_id: Number(l.item), quantity: n, unit_price: p === null ? null : l.price.trim().replace(/,/g, ''), expiry_date: l.expiry || null, supplier_lot: l.lot.trim() || null, weight_kg: kg || null });
    units += n;
    if (o.left && n > (o.left[l.item] ?? 0)) over++;
    if (o.poPrice && p != null && p > (o.poPrice[l.item] ?? Infinity)) priceUp++;
  }
  return { lines: out, bad, over, priceUp, units };
}
// A delivery against an order starts with what is still to come, at the order price.
export function receiveStart(po: Pick<Po, 'lines'>): InLine[] {
  return po.lines.map((l, k) => ({ key: k + 1, item: String(l.item_id), qty: String(Math.max(0, l.quantity - l.received) || ''), price: sarIn(l.unit_price_h), expiry: '', lot: '', kg: '' }));
}
export const isFactory = (u: { role?: string; warehouse_code?: string | null } | null | undefined) => u?.role === 'WAREHOUSE_MANAGER' && u.warehouse_code === 'FAC';

// GET /api/supplier-receipts
export interface Receipt { id: number; received_date: string; notes: string | null; no_po_reason?: string | null; invoice_no: string | null; supplier_name: string; received_by_name: string; lines: { item_code: string; item_name: string; quantity: number; unit_cost_h: number | null }[] }
export const receiptTotal = (r: Pick<Receipt, 'lines'>) => (r.lines.every((l) => l.unit_cost_h != null) ? r.lines.reduce((a, l) => a + l.quantity * (l.unit_cost_h ?? 0), 0) : null);

// ── Supplier invoices (GET /api/finance/invoices, /:id) ──
export type InvState = 'INCOMPLETE' | 'TO_CHECK' | 'MATCHED' | 'IN_REQUEST' | 'PAID';
export const INV_STATE: Record<InvState, [string, Tone]> = {
  INCOMPLETE: ['Needs details', 'plain'], TO_CHECK: ['To check', 'info'], MATCHED: ['Checked', 'gold'], IN_REQUEST: ['In payment request', 'warn'], PAID: ['Paid', 'ok'],
};
export const INV_FILTERS: [string, string][] = [
  ['', 'All'], ['INCOMPLETE,TO_CHECK', 'Needs checking'], ['INCOMPLETE', 'Needs details'], ['TO_CHECK', 'To check'], ['MATCHED', 'Checked'], ['IN_REQUEST', 'In payment request'], ['PAID', 'Paid'],
];
export interface InvRow {
  id: number; received_date: string; invoice_no: string | null; supplier_id: number; supplier_name: string; source_name: string; source_code: string; received_by_name: string;
  total_h: number | null; unpriced: number; request_number: string | null; request_status: string | null; request_id: number | null; state: InvState; matched_at: string | null;
}
export interface InvList { from: string; to: string; receipts: InvRow[]; by_supplier_month: { month: string; supplier_name: string; receipts: number; total_h: number; unpriced: number }[] }
export interface PoMatchLine { item_id: number; item_code: string; item_name: string; ordered: number | null; received_total: number; po_price_h: number | null; invoice_price_h: number | null; issues: string[] }
export interface Invoice extends Omit<InvRow, 'state'> {
  notes: string | null; no_po_reason?: string | null; matched_by_name: string | null; match_note: string | null;
  lines: { item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; quantity: number; unit_cost_h: number | null; standard_cost_h: number | null }[];
  po_match: { po_id: number; po_number: string; lines: PoMatchLine[]; issues: number; extra_cost_h: number } | null;
}
export const PO_ISSUE: Record<string, string> = { PRICE_HIGHER: 'Invoice price is higher than the order', MORE_THAN_ORDERED: 'More delivered than ordered', NOT_ORDERED: 'Not on the order' };
export function invState(r: Pick<Invoice, 'request_status' | 'matched_at' | 'unpriced' | 'invoice_no'>): InvState {
  return r.request_status === 'PAID' ? 'PAID' : r.request_status ? 'IN_REQUEST' : r.matched_at ? 'MATCHED' : r.unpriced || !r.invoice_no ? 'INCOMPLETE' : 'TO_CHECK';
}
// The cost price is "far" from the invoice price when they differ by more than 5%.
export const farFromCost = (price: number | null, cost: number | null) => price != null && cost != null && Math.abs(price - cost) > cost * 0.05;
// Invoice prices as typed: total of the priced lines, and how many are not numbers.
export function readInvoice(lines: { item_id: number; quantity: number }[], prices: Record<number, string>) {
  let bad = 0, total = 0;
  for (const l of lines) {
    const v = parseSar(prices[l.item_id] ?? '');
    if (Number.isNaN(v)) { bad++; continue; }
    total += (v ?? 0) * l.quantity;
  }
  return { bad, total };
}

// ── Statement check (POST /api/finance/statement-check) ──
export const ST_RESULT: Record<string, [string, Tone]> = {
  MATCH: ['Agrees', 'ok'], MATCH_AMOUNT: ['Agrees by amount', 'info'], AMOUNT_DIFFERS: ['Amount differs', 'bad'], NOT_IN_OUR_RECORDS: ['Not in our records', 'bad'], DUPLICATE: ['Listed twice', 'bad'],
  NOT_PRICED: ['We have no price yet', 'info'], NOT_ON_STATEMENT: ['Not on the statement', 'info'], NO_INVOICE_NUMBER: ['We have no invoice number', 'plain'],
};
// A date at the start or the end of what stands before the amount (2026-12-05, 05/12/2026 or 5-12-2026: day first).
function stDate(s: string) {
  const f = s.match(/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})(?=$|[\s,;])/) || s.match(/[\s,;](\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})$/);
  if (!f) return { date: null, rest: s };
  const p = f[1].split(/[/-]/), [y, m, d] = p[0].length === 4 ? p : [p[2], p[1], p[0]], iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  const at = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== iso) return { date: null, rest: s };
  return { date: iso, rest: s.replace(f[1], '').replace(/^[\s,;]+|[\s,;]+$/g, '') };
}
// One statement line per row: invoice number (or date, or both), then the amount (comma, tab or spaces between; pasting from Excel works).
export function parseStatement(text: string) {
  const lines: { invoice_no: string; date?: string; amount: string }[] = [], bad: string[] = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const t = raw.trim(); if (!t) continue;
    const m = t.match(/^(.+?)[\s,;]+((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/);
    if (!m) { bad.push(t); continue; }
    const { date, rest } = stDate(m[1].replace(/[\s,;]+$/, ''));
    lines.push({ invoice_no: rest, ...(date ? { date } : {}), amount: m[2].replace(/,/g, '') });
  }
  return { lines, bad };
}
export interface StLine { invoice_no: string; statement_date?: string | null; result: string; ref?: string; href?: string; date?: string; statement_h: number; ours_h: number | null; diff_h: number | null; paid?: boolean; request_number?: string | null }
export interface StResult {
  clean: boolean; supplier: { supplier_name: string }; from: string; to: string; includes_vat: boolean; vat_rate_bp: number;
  counts: { differs: number; not_ours: number; duplicate: number; not_priced: number; missing: number };
  totals: { statement_h: number; ours_h: number; unpaid_h: number; paid_h: number };
  lines: StLine[]; missing: { date: string; ref: string; href?: string; invoice_no: string | null; result: string; amount_h: number; paid?: boolean; request_number?: string | null }[];
  payments: { paid_date: string; number: string; payment_ref: string | null; total_h: number }[];
}
export const stProblems = (r: Pick<StResult, 'counts'>) => r.counts.differs + r.counts.not_ours + r.counts.duplicate + r.counts.not_priced + r.counts.missing;
// Last month, for the statement dates.
export function lastMonth(today: string): { from: string; to: string } {
  const d = new Date(today.slice(0, 8) + '01T00:00:00Z'); d.setUTCDate(0);
  const to = d.toISOString().slice(0, 10);
  return { from: to.slice(0, 8) + '01', to };
}

// The website's purchasing screens that open natively, with their parameters.
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function buyRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpExecArray | null;
  const mgr = role === 'WAREHOUSE_MANAGER', fin = role === 'ACCOUNTANT' || role === 'CFO';
  if (mgr || fin || role === 'ADMIN') {
    if (path === '#/po') return { pathname: '/buy', params: query };
    if ((m = /^#\/po\/(\d+)$/.exec(path))) return { pathname: '/buy/po/[id]', params: { id: m[1] } };
  }
  if (mgr) {
    if (path === '#/po/new') return { pathname: '/buy/edit', params: query };
    if ((m = /^#\/po\/(\d+)\/edit$/.exec(path))) return { pathname: '/buy/edit', params: { id: m[1] } };
    if ((m = /^#\/po\/(\d+)\/receive$/.exec(path))) return { pathname: '/buy/receive/[id]', params: { id: m[1] } };
    if (path === '#/supplier') return { pathname: '/buy/receiving' };
  }
  if (fin) {
    if (path === '#/invoices') return { pathname: '/buy/invoices', params: query };
    if ((m = /^#\/invoices\/(\d+)$/.exec(path))) return { pathname: '/buy/invoice/[id]', params: { id: m[1] } };
    if (path === '#/statement-check') return { pathname: '/buy/statement' };
  }
  return null;
}
