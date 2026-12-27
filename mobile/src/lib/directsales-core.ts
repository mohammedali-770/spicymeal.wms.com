// Goods sold straight from the warehouse or factory to a customer, and the selling price list (the website's
// public/directsales.js). Pure functions only, so they can be tested without a phone.
import { parseSar, type CustInvoice } from './books-core.ts';
import type { NativeRoute } from './orders-core';
import type { TpItem } from './finstock-core';

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';
export type DsStatus = 'PRICE_APPROVAL' | 'READY' | 'INVOICED' | 'REJECTED' | 'CANCELLED';
export const DS_STATE: Record<DsStatus, [string, Tone]> = {
  PRICE_APPROVAL: ['Price waiting for the CFO', 'info'], READY: ['Ready for its invoice', 'gold'], INVOICED: ['Invoiced', 'ok'], REJECTED: ['Turned down', 'bad'], CANCELLED: ['Cancelled', 'plain'],
};
export type DsTab = 'open' | 'invoiced' | 'closed';
export const DS_TABS: [DsTab, string, string][] = [['open', 'Not invoiced yet', 'PRICE_APPROVAL,READY'], ['invoiced', 'Invoiced', 'INVOICED'], ['closed', 'Stopped', 'REJECTED,CANCELLED']];

export interface DsRow {
  id: number; number: string; status: DsStatus; sale_date: string; customer_id: number; customer_name: string; source_code: string; source_name: string;
  subtotal_h: number; invoice_id: number | null; invoice_number: string | null; items: string[];
}
// unit_cost_h, cost_h and the customer's balance come only to accounts, the CFO and the administrator
export interface DsLine {
  item_id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; quantity: number; list_price_h: number | null; unit_price_h: number;
  amount_h: number; returned: number; stock: number; short: boolean; unit_cost_h?: number | null;
}
export interface DsSale extends Omit<DsRow, 'items'> {
  from_lead_id?: number | null; // recorded from a quote of Company Sales
  note: string | null; price_reason: string | null; created_by_name: string; created_at: string; decided_by_name: string | null; decided_at: string | null; decision_note: string | null;
  vat_h: number; total_h: number; lines: DsLine[]; cost_h?: number | null; customer_owed_h?: number; customer_overdue_h?: number; credit_limit_h?: number | null; over_limit?: boolean;
  zatca?: 'off' | 'test' | 'real'; // 'real': ZATCA accepts the invoice from here, so no number is typed
  can: { decide: boolean; invoice: boolean; reject: boolean; withdraw: boolean };
}
export interface DsItem { id: number; item_code: string; item_name: string; item_name_ar: string | null; category: string; unit: string | null; available: number; price_h: number | null }
export interface DsOptions { vat_rate_bp: number; customers: { id: number; name: string }[]; items: DsItem[] }
export type SellItem = TpItem;

// The note at the top of a sale: may the goods be handed over?
export function saleNote(d: Pick<DsSale, 'status' | 'invoice_id'>): { phrase: string; tone: 'warn' | 'ok' | 'bad' } {
  if (d.status === 'PRICE_APPROVAL') return { phrase: 'Waiting for the CFO to approve the price. Do not hand over the goods yet.', tone: 'warn' };
  if (d.status === 'READY') return { phrase: 'Waiting for accounts to issue the invoice. Do not hand over the goods yet.', tone: 'warn' };
  if (d.status === 'INVOICED') return { phrase: 'Invoiced and taken out of stock. The goods can be handed over.', tone: 'ok' };
  if (d.status === 'REJECTED') return { phrase: 'This sale was turned down. No stock was moved.', tone: 'bad' };
  return { phrase: d.invoice_id ? 'The invoice was cancelled and the goods are back in stock.' : 'This sale was withdrawn. No stock was moved.', tone: 'bad' };
}
export const profit = (d: Pick<DsSale, 'subtotal_h' | 'cost_h'>): { h: number; pct: number } | null =>
  (d.cost_h == null || !d.subtotal_h ? null : { h: d.subtotal_h - d.cost_h, pct: Math.round(((d.subtotal_h - d.cost_h) / d.subtotal_h) * 1000) / 10 });

// ── A new sale ──
export interface SaleDraft { key: number; item: string; qty: string; price: string } // an empty price is the list price
export type LineProblem = 'item' | 'twice' | 'qty' | 'over' | 'price' | null;
export function readSale(lines: SaleDraft[], o: Pick<DsOptions, 'items' | 'vat_rate_bp'>) {
  const byId = new Map(o.items.map((i) => [String(i.id), i]));
  const out: { item_id: number; quantity: number; unit_price: string | null }[] = [];
  const state: { problem: LineProblem; amount: number | null; special: boolean }[] = [];
  let sub = 0, vat = 0, bad = 0, special = false;
  for (const l of lines) {
    const it = byId.get(l.item), typed = parseSar(l.price), price = typed === null ? it?.price_h ?? null : typed, q = Number(l.qty);
    if (!l.item && !l.qty.trim() && !l.price.trim()) { state.push({ problem: null, amount: null, special: false }); continue; }
    const problem: LineProblem = !it ? 'item' : out.some((x) => x.item_id === it.id) ? 'twice' : !/^\d+$/.test(l.qty.trim()) || q <= 0 ? 'qty' : q > it.available ? 'over'
      : price === null || Number.isNaN(price) || price <= 0 ? 'price' : null;
    if (problem) { bad++; state.push({ problem, amount: null, special: false }); continue; }
    const amount = q * price!, own = price !== it!.price_h;
    sub += amount; vat = Math.round((sub * o.vat_rate_bp) / 10000); special ||= own;
    out.push({ item_id: it!.id, quantity: q, unit_price: typed === null ? null : (typed / 100).toFixed(2) });
    state.push({ problem: null, amount, special: own });
  }
  return { lines: out, state, sub, vat, total: sub + vat, bad, special };
}

// ── Goods a customer gave back ──
export const returnable = (s: NonNullable<CustInvoice['sale']>) => s.lines.filter((l) => l.quantity > l.returned);
export const returnBody = (s: NonNullable<CustInvoice['sale']>, v: Record<string, string>) => ({
  date: v.date, reason: v.reason, einvoice_no: v.einvoice_no, returns: returnable(s).map((l) => ({ item_id: l.item_id, quantity: (v['q' + l.item_id] ?? '').trim() })),
});

// Website links → app screens.
export function directSalesRoute(href: string, role: string | undefined): NativeRoute | null {
  const books = role === 'ACCOUNTANT' || role === 'CFO' || role === 'ADMIN', mgr = role === 'WAREHOUSE_MANAGER';
  if (!books && !mgr) return null;
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  const m = /^#\/direct-sales\/(\d+)$/.exec(path);
  if (path === '#/direct-sales') return { pathname: '/direct', params: query };
  if (path === '#/direct-sales/new' && mgr) return { pathname: '/direct/new', params: query };
  if (m) return { pathname: '/direct/[id]', params: { id: m[1] } };
  if (path === '#/selling-prices' && books) return { pathname: '/direct/prices', params: query };
  return null;
}
