// Company Sales: the companies we are trying to sell meals or goods to, from the first contact to the invoice (the
// website's public/companysales.js). Pure functions only, so they can be tested without a phone.
import { parseSar } from './books-core.ts';
import type { NativeRoute } from './orders-core';

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold' | 'teal';
export type Stage = 'NEW' | 'TALKING' | 'QUOTED' | 'WON' | 'LOST';
export const CB_STAGE: Record<Stage, [string, Tone]> = { NEW: ['New', 'plain'], TALKING: ['Talking', 'teal'], QUOTED: ['Quote given', 'info'], WON: ['Won', 'ok'], LOST: ['Lost', 'bad'] };
export type StageTab = Stage | 'OPEN' | 'PRICE' | 'ACCOUNTS' | 'ALL'; // PRICE and ACCOUNTS: what waits for the CFO, and for accounts
export const CB_TABS: [StageTab, string][] = [['OPEN', 'Open'], ['NEW', 'New'], ['TALKING', 'Talking'], ['QUOTED', 'Quote given'], ['WON', 'Won'], ['LOST', 'Lost'], ['PRICE', 'Price waiting for the CFO'], ['ACCOUNTS', 'Waiting for accounts'], ['ALL', 'All']];
/** The two waiting tabs show only while something waits there. */
export const tabsFor = (counts: Record<StageTab, number>, on: StageTab) => CB_TABS.filter(([k]) => (k !== 'PRICE' && k !== 'ACCOUNTS') || k === on || counts[k] > 0);
export type QuoteStatus = 'PRICE_APPROVAL' | 'READY' | 'REJECTED' | 'SENT' | 'ACCEPTED' | 'REFUSED' | 'REPLACED' | 'CANCELLED';
export const CB_QUOTE: Record<QuoteStatus, [string, Tone]> = {
  PRICE_APPROVAL: ['Price waiting for the CFO', 'info'], READY: ['Ready to give', 'gold'], REJECTED: ['Price rejected', 'bad'], SENT: ['Given to the company', 'teal'],
  ACCEPTED: ['Accepted', 'ok'], REFUSED: ['Not accepted', 'bad'], REPLACED: ['Replaced', 'plain'], CANCELLED: ['Cancelled', 'plain'],
};
export type Kind = 'MEALS' | 'GOODS';
export const CB_KIND: Record<Kind, string> = { MEALS: 'Cooked meals', GOODS: 'Goods from the warehouse or factory' };
export const CB_NOTE: Record<string, string> = {
  CALL: 'Phone call', VISIT: 'Visit', MESSAGE: 'Message', NOTE: 'Note', QUOTE: 'Quote made', SENT: 'Quote given to the company', WON: 'Quote accepted', LOST: 'Lost', REOPENED: 'Opened again',
  INVOICE: 'Invoice issued', SALE: 'Direct sale recorded', UNDONE: 'Answer taken back',
};
export const TYPED_NOTES = ['CALL', 'VISIT', 'MESSAGE', 'NOTE'];

export interface Person { id: number; name: string }
export interface LeadRow {
  id: number; number: string; company: string; wants: string; stage: Stage; value_h: number | null; owner_id: number; owner_name: string; next_date: string | null; next_step: string | null;
  late: boolean; due: boolean; lost_reason: string | null; quote: { id: number; number: string; status: QuoteStatus; subtotal_h: number; valid_until: string } | null;
}
export interface LeadList {
  today: string; stage: StageTab; rows: LeadRow[]; more: number; partial?: boolean; counts: Record<StageTab, number>; owners: Person[]; can: { edit: boolean };
  totals: { open: number; open_value_h: number; due: number; won_month: number; won_month_h: number; closed_90: number; won_90: number };
}
export interface QuoteLine {
  id: number; menu_item_id: string | null; size_key: string | null; item_id: number | null; item_code: string | null; name: string; name_ar: string | null; quantity: number; list_price_h: number | null; unit_price_h: number;
}
export interface Quote {
  id: number; number: string; kind: Kind; status: QuoteStatus; warehouse_id: number | null; warehouse_code: string | null; branch_id: number | null; branch_name: string | null; for_date: string | null; valid_until: string;
  expired: boolean; note: string | null; price_reason: string | null; decision_note: string | null; subtotal_h: number; vat_h: number; total_h: number; created_by_name: string; created_at: string;
  invoice_id: number | null; invoice_number: string | null; invoice_status: string | null; sale_id: number | null; sale_number: string | null; sale_status: string | null; lines: QuoteLine[];
}
export interface Company { company_name?: string | null; company_name_ar?: string | null; vat_number?: string | null; cr_number?: string | null; address?: string | null }
export interface Lead extends Omit<LeadRow, 'quote'> {
  contact_name: string | null; phone: string | null; email: string | null; source: string | null; customer_id: number | null; customer_name: string | null; created_at: string; created_by_name?: string | null; owner_active?: number; company_info: Company;
  quotes: Quote[]; notes: { id: number; kind: string; text: string; at: string; by_name: string }[]; owners?: Person[]; customers?: Person[];
  zatca?: 'off' | 'test' | 'real'; // 'real': ZATCA accepts the invoice from here, so no number is typed
  can: { edit: boolean; note: boolean; quote: boolean; lose: boolean; reopen: boolean; decide: boolean; send: boolean; accept: boolean; customer: boolean; invoice: boolean; sale: boolean; unaccept: boolean; open_invoice: boolean; open_sale: boolean };
}
export interface MenuMeal { menu_item_id: string; size_key: string; category: string | null; name: string; name_ar: string | null; price_h: number | null }
/** A meal's name with its size kept in reading order: "(4 pieces)" inside Arabic would otherwise read "(pieces 4)". */
export const mealLabel = (name: string) => name.replace(/\(([^()]+)\)$/, '(\u2068$1\u2069)');
export interface Goods { id: number; warehouse_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; price_h: number | null }
export interface QuoteOptions { vat_rate_bp: number; menu: MenuMeal[]; goods: Goods[]; warehouses: { id: number; code: string; name: string }[]; branches: { id: number; branch_name: string }[]; owners: Person[] }

/** The quote being worked on: the newest, unless a newer one took its place. */
export const currentQuote = (d: Pick<Lead, 'quotes'>): Quote | null => (d.quotes[0] && d.quotes[0].status !== 'REPLACED' ? d.quotes[0] : null);
export const wonShare = (t: LeadList['totals']) => (t.closed_90 ? `${Math.round((t.won_90 / t.closed_90) * 100)}%` : '—');

/** What happens next with the quote, in one line (cbQuoteNote on the website). */
export function quoteNote(q: Pick<Quote, 'status' | 'kind' | 'expired' | 'invoice_status' | 'sale_status'>, customer: number | null, can: { quote: boolean; send: boolean; decide: boolean }): { phrase: string; tone: 'gold' | 'warn' | 'bad' | 'ok' } {
  const passed = { phrase: can.quote ? 'The last day of this quote has passed. Make a new one, or record the answer if the company still accepts it.' : 'The last day of this quote has passed.', tone: 'warn' } as const;
  switch (q.status) {
    case 'PRICE_APPROVAL': return { phrase: can.decide ? 'A price here is not the list price. Approve it or reject it.' : can.quote ? 'A price here is not the list price. Give the quote to the company once the CFO has approved it.' : 'Waiting for the CFO to approve the price.', tone: 'warn' };
    case 'READY': return q.expired ? passed : { phrase: can.send ? 'Share the quote with the company, then press “Given to the company”.' : 'Waiting to be given to the company.', tone: 'gold' };
    case 'REJECTED': return { phrase: can.quote ? 'The CFO did not approve the price. Make a new quote.' : 'The CFO did not approve the price.', tone: 'bad' };
    case 'SENT': return q.expired ? passed : { phrase: 'Waiting for the company to answer.', tone: 'gold' };
    case 'REFUSED': return { phrase: 'The company did not accept this quote.', tone: 'bad' };
    case 'CANCELLED': return { phrase: 'This quote was cancelled.', tone: 'bad' };
    default:
  }
  if (q.invoice_status === 'ISSUED' || q.sale_status === 'INVOICED') return { phrase: 'The order is invoiced.', tone: 'ok' };
  if (['PRICE_APPROVAL', 'READY'].includes(q.sale_status ?? '')) return { phrase: 'The order is recorded in Direct Sales. Accounts issue its invoice there.', tone: 'ok' };
  if (!customer) return { phrase: 'Waiting for accounts to choose the customer.', tone: 'warn' };
  return { phrase: q.kind === 'MEALS' ? 'Waiting for accounts to issue the invoice.' : 'Waiting for the manager to record the sale.', tone: 'warn' };
}

// ── A new quote ──
export const OTHER = 'other'; // a line that is not on the menu: its name is typed
export const mealKey = (m: { menu_item_id: string | null; size_key: string | null }) => `${m.menu_item_id}/${m.size_key ?? ''}`;
export interface QuoteDraft { key: number; item: string; name: string; qty: string; price: string } // an empty price is the list price
export type QuoteProblem = 'item' | 'twice' | 'qty' | 'price' | null;
export function readQuote(lines: QuoteDraft[], kind: Kind, o: Pick<QuoteOptions, 'menu' | 'goods' | 'vat_rate_bp'>) {
  const list = new Map<string, number | null>(kind === 'GOODS' ? o.goods.map((g) => [String(g.id), g.price_h]) : o.menu.map((m) => [mealKey(m), m.price_h]));
  const out: Record<string, unknown>[] = [], seen = new Set<string>();
  const state: { problem: QuoteProblem; amount: number | null; list: number | null }[] = [];
  let sub = 0, vat = 0, bad = 0, special = false;
  for (const l of lines) {
    const other = kind === 'MEALS' && l.item === OTHER, known = !other && list.has(l.item), own = known ? list.get(l.item) ?? null : null;
    if (!l.item && !l.qty.trim() && !l.price.trim()) { state.push({ problem: null, amount: null, list: null }); continue; }
    const typed = parseSar(l.price), price = typed === null ? own : typed, q = Number(l.qty);
    const problem: QuoteProblem = !known && !(other && l.name.trim()) ? 'item' : known && seen.has(l.item) ? 'twice' : !/^\d+$/.test(l.qty.trim()) || q <= 0 ? 'qty' : price === null || Number.isNaN(price) || price <= 0 ? 'price' : null;
    if (problem) { bad++; state.push({ problem, amount: null, list: own }); continue; }
    if (known) seen.add(l.item);
    const amount = q * price!;
    sub += amount; vat = Math.round((sub * o.vat_rate_bp) / 10000); special ||= price !== own;
    const cut = l.item.lastIndexOf('/');
    out.push({ quantity: q, unit_price: typed === null ? null : (typed / 100).toFixed(2),
      ...(kind === 'GOODS' ? { item_id: Number(l.item) } : other ? { name: l.name.trim() } : { menu_item_id: l.item.slice(0, cut), size_key: l.item.slice(cut + 1) }) });
    state.push({ problem: null, amount, list: own });
  }
  return { lines: out, state, sub, vat, total: sub + vat, bad, special };
}
/** The lines of an earlier quote, to change. A meal that left the menu stays as a typed line. */
export function draftOf(q: Pick<Quote, 'kind' | 'lines'>, o: Pick<QuoteOptions, 'menu' | 'goods'>, key: () => number): QuoteDraft[] {
  return q.lines.map((l) => {
    const at = q.kind === 'GOODS' ? o.goods.find((g) => g.id === l.item_id) : l.menu_item_id ? o.menu.find((m) => mealKey(m) === mealKey(l)) : undefined;
    const item = at ? (q.kind === 'GOODS' ? String(l.item_id) : mealKey(l)) : q.kind === 'GOODS' ? '' : OTHER;
    return { key: key(), item, name: item === OTHER ? l.name : '', qty: String(l.quantity), price: at && at.price_h === l.unit_price_h ? '' : (l.unit_price_h / 100).toFixed(2) };
  });
}

// ── The quote as the company gets it (a PDF) ──
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const money = (h: number) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function quoteHtml(d: Pick<Lead, 'company' | 'contact_name' | 'company_info'>, q: Quote, ar: boolean, t: (p: string) => string, date: (ymd: string) => string, made: string): string {
  const c = d.company_info, own = (ar && c.company_name_ar) || c.company_name || 'SpicyMeal';
  const css = 'body{margin:0;padding:32px;font:13px -apple-system,system-ui,Roboto,sans-serif;color:#1f1a17}h1{font-size:22px;margin:0}.top{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #1f1a17;padding-bottom:12px}'
    + '.k{color:#6b625a;font-size:11px;margin-top:8px}.two{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin:8px 0 18px}table{width:100%;border-collapse:collapse}th{font-size:11px;color:#6b625a;text-align:start}th,td{padding:8px 6px;border-bottom:1px solid #e5ddd3}'
    + '.n{text-align:end;white-space:nowrap}tr.t td{font-weight:700;border-bottom:none}.note{margin-top:16px;white-space:pre-wrap}.m{font-size:16px;font-weight:700}';
  const name = (l: QuoteLine) => esc((ar && l.name_ar) || l.name).replace(/\(([^()]+)\)$/, '(<bdi>$1</bdi>)');
  const row = (k: string, v: number, cls = '') => `<tr${cls}><td colspan="3" class="n">${esc(t(k))}</td><td class="n">${money(v)}</td></tr>`;
  return `<!doctype html><html dir="${ar ? 'rtl' : 'ltr'}" lang="${ar ? 'ar' : 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>`
    + `<div class="top"><div><div class="m"><bdi>${esc(own)}</bdi></div>${c.address ? `<div><bdi>${esc(c.address)}</bdi></div>` : ''}${c.vat_number ? `<div>${esc(t('VAT number'))}: <bdi>${esc(c.vat_number)}</bdi></div>` : ''}${c.cr_number ? `<div>${esc(t('CR number'))}: <bdi>${esc(c.cr_number)}</bdi></div>` : ''}</div>`
    + `<div class="n"><h1>${esc(t('Quotation'))}</h1><div><bdi>${esc(q.number)}</bdi></div><div><bdi>${esc(made)}</bdi></div></div></div>`
    + `<div class="two"><div><div class="k">${esc(t('Prepared for'))}</div><b><bdi>${esc(d.company)}</bdi></b>${d.contact_name ? `<div><bdi>${esc(d.contact_name)}</bdi></div>` : ''}</div>`
    + `<div><div class="k">${esc(t('Valid until'))}</div><b>${date(q.valid_until)}</b>${q.for_date ? `<div class="k">${esc(t('Day of the order'))}</div><b>${date(q.for_date)}</b>` : ''}</div></div>`
    + `<table><thead><tr><th>${esc(t('Description'))}</th><th class="n">${esc(t('Quantity'))}</th><th class="n">${esc(t('Price SAR'))}</th><th class="n">${esc(t('Amount SAR'))}</th></tr></thead><tbody>`
    + q.lines.map((l) => `<tr><td><bdi>${name(l)}</bdi></td><td class="n">${l.quantity.toLocaleString('en-US')}</td><td class="n">${money(l.unit_price_h)}</td><td class="n">${money(l.quantity * l.unit_price_h)}</td></tr>`).join('')
    + `${row('Before VAT', q.subtotal_h)}${row('VAT', q.vat_h)}${row('Total', q.total_h, ' class="t"')}</tbody></table>${q.note ? `<div class="note" dir="auto">${esc(q.note)}</div>` : ''}</body></html>`;
}

// Website links → app screens.
export const CB_READERS = ['MARKETING', 'WAREHOUSE_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'];
export function companySalesRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!role || !CB_READERS.includes(role)) return null;
  const [path, q = ''] = href.split('?'), query = Object.fromEntries(new URLSearchParams(q));
  if (path === '#/company-sales') return { pathname: '/company', params: query };
  const m = /^#\/company-sales\/(\d+)(\/quote)?$/.exec(path);
  if (!m) return null;
  if (!m[2]) return { pathname: '/company/[id]', params: { id: m[1] } };
  return role === 'ACCOUNTANT' ? null : { pathname: '/company/quote', params: { ...query, id: m[1] } };
}
