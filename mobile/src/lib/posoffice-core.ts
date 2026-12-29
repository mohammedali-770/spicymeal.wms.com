// The office side of the branch POS (the website's #/pos, public/pos.js), for the administrator, the CFO and accounts:
// the sales the iPads sent with each receipt, the daily reports and the shifts with their cash counts. Pure functions
// only, so they can be tested. The till itself is /pos (lib/pos-core.ts).
import type { NativeRoute } from './orders-core';
import type { TaxState } from './tax-core';

export const POS_OFFICE_ROLES = ['ADMIN', 'CFO', 'ACCOUNTANT'];
export const POS_MANAGE_ROLES = ['ADMIN', 'CFO'];
export const POS_ZATCA_ROLES = ['ADMIN', 'CFO'];

// the website's tabs, each a native screen
export type PosTab = 'sales' | 'report' | 'shifts' | 'tills' | 'cashiers' | 'addons' | 'discounts' | 'zatca';
export const POS_TABS: [PosTab, string][] = [['sales', 'Sales'], ['report', 'Reports'], ['shifts', 'Till shifts'], ['tills', 'Tills'], ['cashiers', 'Till cashiers'],
  ['addons', 'Add-ons'], ['discounts', 'Discounts'], ['zatca', 'ZATCA e-invoices']];
export const TAB_PATH: Record<PosTab, string> = { sales: '/posoffice', report: '/posoffice/report', shifts: '/posoffice/shifts', tills: '/posoffice/tills',
  cashiers: '/posoffice/cashiers', addons: '/posoffice/addons', discounts: '/posoffice/discounts', zatca: '/posoffice/zatca' };
export const posTabs = (role: string | undefined) => POS_TABS.filter(([k]) => k !== 'zatca' || POS_ZATCA_ROLES.includes(role ?? ''));

export interface PosFilter { from: string; to: string; branch_id: string; training: string }
const FILTER_KEYS: (keyof PosFilter)[] = ['from', 'to', 'branch_id', 'training'];
export const posFilter = (p: Partial<Record<string, string | string[] | undefined>>): PosFilter =>
  Object.fromEntries(FILTER_KEYS.map((k) => [k, typeof p[k] === 'string' ? (p[k] as string) : ''])) as unknown as PosFilter;
// the query string the server reads; empty values are left out (the server then uses today)
export const posQuery = (f: Partial<PosFilter>, keys: (keyof PosFilter)[] = FILTER_KEYS) =>
  new URLSearchParams(keys.filter((k) => f[k]).map((k) => [k, f[k] as string])).toString();

// Website links that open these screens natively.
export function posOfficeRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!POS_OFFICE_ROLES.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  if (path !== '#/pos') return null;
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  // an unknown tab, or ZATCA for accounts, shows the sales (as the website does)
  const asked = (params.tab || 'sales') as PosTab;
  const tab = TAB_PATH[asked] && (asked !== 'zatca' || POS_ZATCA_ROLES.includes(role ?? '')) ? asked : 'sales';
  const pathname = TAB_PATH[tab];
  if (tab === 'zatca') return { pathname, params: params.status ? { status: params.status } : {} };
  if (!['sales', 'report', 'shifts'].includes(tab)) return { pathname, params: {} };
  return { pathname, params: Object.fromEntries(Object.entries(params).filter(([k, v]) => v && FILTER_KEYS.includes(k as keyof PosFilter))) };
}

// ── words ──
export const POS_TYPES: Record<string, string> = { PICKUP: 'Pickup', DINE_IN: 'Dine-in', DELIVERY: 'Delivery', CALL_CENTER: 'Call centre', APP: 'Spicy Meal app', AGGREGATOR: 'Delivery app' };
export const POS_STATUS: Record<string, [string, 'ok' | 'bad']> = { PAID: ['Paid', 'ok'], VOIDED: ['Voided', 'bad'], REFUNDED: ['Refunded', 'bad'] };
export const POS_METHODS: Record<string, string> = { CASH: 'Cash', CARD: 'Card', OTHER: 'Other' };

// ── sales (GET /api/pos/sales) ──
export interface PosSaleRow { id: number; order_no: string; branch_name: string; till_name: string; order_type: string; status: string; created_at: string; day: string; cashier: string | null; total_h: number; vat_h: number; discount_h: number }
export interface PosSales {
  from: string; to: string; training: boolean; branches: { id: number; branch_name: string }[]; orders: PosSaleRow[];
  totals: { orders: number; total_h: number; vat_h: number; discount_h: number; voided: number; by_method: Record<string, number> };
}

// ── one receipt (GET /api/pos/orders/:id) ──
export interface PosAddonLine { name: string; price_h: number }
export interface PosReceipt {
  order: { id: number; order_no: string; branch_name: string; till_name: string; created_at: string; order_type: string; status: string; status_reason: string | null; status_by_name: string | null; status_at: string | null;
    customer_name: string | null; customer_phone: string | null; subtotal_h: number; discount_h: number; total_h: number; vat_h: number; cashier: string | null };
  lines: { id: number; name_en: string | null; name_ar: string | null; size: string | null; qty: number; unit_price_h: number; total_h: number; addons: PosAddonLine[] }[];
  payments: { method: string; brand: string | null; amount_h: number; reference: string | null }[];
  refunds: { id: number; number: string; created_at: string; reason: string; amount_h: number; cashier: string | null; lines: { name_en: string | null; name_ar: string | null; qty: number }[]; payments: { method: string; amount_h: number }[] }[];
  tax?: { buyer: { name: string }; docs: { id: number; kind: 'INVOICE' | 'CREDIT'; number: string; state: TaxState; test: boolean }[] } | null; // a sale to a company
}
export const itemName = (i: { name_en?: string | null; name_ar?: string | null; size?: string | null }, lang: string) =>
  `${(lang === 'ar' && i.name_ar ? i.name_ar : i.name_en || i.name_ar) ?? ''}${i.size ? ` · ${i.size}` : ''}`;

// ── shifts (GET /api/pos/shifts) ──
export interface PosShiftRow { id: number; branch_name: string; till_name: string; opened_at: string; opened_by: string | null; closed_at: string | null; closed_by: string | null; orders: number;
  opening_cash_h: number; cash_refunds_h: number; cash_expected_h: number; cash_counted_h: number | null; diff_h: number | null; note: string | null }
export interface PosShifts { from: string; to: string; training: boolean; shifts: PosShiftRow[] }
// short (negative), over (positive), exact (0) or not counted yet (null)
export const diffTone = (d: number | null): 'bad' | 'warn' | 'ok' | 'plain' => (d == null ? 'plain' : d < 0 ? 'bad' : d > 0 ? 'warn' : 'ok');

// ── reports (GET /api/pos/report) ──
export interface PosReport {
  from: string; to: string; branches?: { id: number; branch_name: string }[];
  totals: { net_h: number; sales_h: number; refunds_h: number; refunds: number; discount_h: number; net_vat_h: number; orders: number; average_h: number; voids: number };
  days: { day: string; orders: number; sales_h: number; discount_h: number; refunds_h: number; net_h: number; vat_h: number; voids: number }[];
  by_method: { method: string; sales_h: number; refunds_h: number; net_h: number }[];
  by_type: { order_type: string; orders: number; sales_h: number }[];
  by_cashier: { cashier: string; branch_name: string | null; orders: number; sales_h: number; refunds: number; refunds_h: number; voids: number }[];
  top_items: { name_en: string | null; name_ar: string | null; size: string | null; qty: number; sales_h: number; qty_back: number | null }[];
  shifts: { branch_name: string; till_name: string; opened_by: string | null; opened_at: string; opening_cash_h: number; cash_sales_h: number; cash_refunds_h: number; cash_expected_h: number; cash_counted_h: number | null; diff_h: number | null }[];
}

// the report as one table for Excel: each part under its own title, a blank row between parts (the website makes one sheet per part)
type Cell = string | number | null | undefined;
const r2 = (h: number | null | undefined) => (h == null ? '' : (Math.round(h) / 100).toFixed(2));
export function reportCsv(o: PosReport, t: (s: string) => string, lang: string): string {
  const parts: [string, string[], Cell[][]][] = [
    ['By day', ['Business day', 'Orders', 'Sales', 'Discounts', 'Refunds', 'Net sales', 'VAT', 'Voided'], o.days.map((d) => [d.day, d.orders, r2(d.sales_h), r2(d.discount_h), r2(d.refunds_h), r2(d.net_h), r2(d.vat_h), d.voids])],
    ['By payment', ['Payment', 'Sales', 'Refunds', 'Net'], o.by_method.map((m) => [t(POS_METHODS[m.method] ?? m.method), r2(m.sales_h), r2(m.refunds_h), r2(m.net_h)])],
    ['By order type', ['Order type', 'Orders', 'Sales'], o.by_type.map((x) => [t(POS_TYPES[x.order_type] ?? x.order_type), x.orders, r2(x.sales_h)])],
    ['By cashier', ['Cashier', 'Branch', 'Orders', 'Sales', 'Refunds', 'Refunded', 'Voided'], o.by_cashier.map((c) => [c.cashier, c.branch_name ?? '', c.orders, r2(c.sales_h), c.refunds, r2(c.refunds_h), c.voids])],
    ['Top items', ['Item', 'Sold', 'Sales', 'Returned'], o.top_items.map((i) => [itemName(i, lang), i.qty, r2(i.sales_h), i.qty_back ?? ''])],
    ['Shift cash', ['Branch', 'Till', 'Cashier', 'Opened', 'Opening cash', 'Cash sales', 'Cash refunds', 'Cash expected', 'Cash counted', 'Short / over'],
      o.shifts.map((s) => [s.branch_name, s.till_name, s.opened_by ?? '', s.opened_at, r2(s.opening_cash_h), r2(s.cash_sales_h), r2(s.cash_refunds_h), r2(s.cash_expected_h), r2(s.cash_counted_h), r2(s.diff_h)])],
  ];
  const cell = (v: Cell) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows: Cell[][] = [];
  parts.forEach(([title, head, body], i) => { if (i) rows.push([]); rows.push([t(title)], head.map(t), ...body); });
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
