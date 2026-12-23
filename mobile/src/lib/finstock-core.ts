// The finance stock reports in the app (the website's #/summary, #/statement, #/stock-value, #/costs and #/food-cost):
// what each branch was sent at cost, one branch's statement for a month, the stock value on a day, the cost price of
// each item, and the transfer prices with the food cost of factory products. No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

const FIN = ['ACCOUNTANT', 'CFO'];
// which website links open these native screens, with their parameters
export function finStockRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const params = Object.fromEntries(new URLSearchParams(q));
  const r = role ?? '';
  if (path === '#/food-cost') return [...FIN, 'ADMIN'].includes(r) ? { pathname: '/books/food-cost', params } : null;
  if (!FIN.includes(r)) return null;
  const to = ({ '#/summary': '/books/stock-summary', '#/statement': '/books/statement', '#/stock-value': '/books/stock-value', '#/costs': '/books/costs' } as Record<string, string>)[path];
  return to ? { pathname: to, params } : null;
}

export interface SrcItem { id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; category?: string; source_code: string; source_name: string }
export interface SummaryBranch { branch_id: number; branch_code: string; branch_name: string; wh_orders: number; fac_orders: number; wh_qty: number; fac_qty: number; wh_value_h: number; fac_value_h: number; missing: number; returned_qty: number; returned_value_h: number; total_value_h: number }
export interface Summary { from: string; to: string; branches: SummaryBranch[]; missing_costs: number;
  totals: { wh_orders: number; fac_orders: number; wh_value_h: number; fac_value_h: number; returned_value_h: number; total_value_h: number } }
export interface StLine { item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; accepted_quantity: number; received_quantity: number | null; unit_cost_h: number | null; value_h: number | null }
export interface StOrder { id: number; order_date: string; status: string; source_name: string; source_code: string; driver_name: string | null; value_h: number; lines: StLine[] }
export interface StReturn { adj_date: string; source_code: string; source_name: string; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; quantity: number; unit_cost_h: number | null; value_h: number | null }
export interface BranchStatement { branch: { id: number; branch_code: string; branch_name: string }; month: string; locked: boolean; generated_at: string; orders: StOrder[]; returns: StReturn[];
  totals: { wh_h: number; fac_h: number; returns_h: number; total_h: number; missing: number; diff_lines: number; diff_value_h: number } }
export interface ValueItem extends SrcItem { quantity: number; unit_cost_h: number | null; value_h: number }
export interface StockValue { date: string; items: ValueItem[]; by_source: { source_code: string; source_name: string; value_h: number; categories: Record<string, number> }[]; total_value_h: number; missing_costs: number }
export interface CostItem extends SrcItem { orderable: number; unit_cost_h: number | null; cost_from: string | null; next_cost_h: number | null; next_cost_from: string | null; last_purchase_h: number | null }
export interface CostHist { id: number; unit_cost_h?: number; price_h?: number; effective_from: string; note: string | null; created_at: string; created_by_name: string }
export interface TpItem extends SrcItem { unit_cost_h: number | null; price_h: number | null; price_from: string | null; next_price_h: number | null; next_price_from: string | null; margin_pct: number | null }
export interface FoodCostRow { id: number; item_code: string; item_name: string; item_name_ar: string | null; unit: string | null; lines: { item_id: number; item_code: string; item_name: string; quantity: number; unit_cost_h: number | null; cost_h: number | null }[];
  inputs_without_cost: number; recipe_cost_h: number | null; unit_cost_h: number | null; price_h: number | null; food_cost_pct: number | null }
export interface FoodCost { date: string; rows: FoodCostRow[]; average_food_cost_pct?: number | null; without_recipe?: number; without_price?: number }

// an item's search text: code and both names
const hay = (i: SrcItem) => `${i.item_code} ${i.item_name} ${i.item_name_ar ?? ''}`.toLowerCase();
export function filterItems<I extends SrcItem>(rows: I[], f: { src?: string; q?: string }): I[] {
  const q = (f.q ?? '').trim().toLowerCase();
  return rows.filter((i) => (!f.src || i.source_code === f.src) && (!q || hay(i).includes(q)));
}
// last purchase differs from the cost price by more than 5%
export const offCost = (i: Pick<CostItem, 'last_purchase_h' | 'unit_cost_h'>) => i.last_purchase_h != null && i.unit_cost_h != null && Math.abs(i.last_purchase_h - i.unit_cost_h) > i.unit_cost_h * 0.05;

// "1,234.5" or "١٢٫٥٠" → halalas; '' → null; anything else NaN
export function parsePrice(v: string): number | null {
  const s = String(v ?? '').replace(/[,٬\s]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.');
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}
// the new prices typed against items: the lines to send (plain numbers, as the server reads them) and how many are wrong
export type PriceLine = { item_id: number; unit_cost?: string; price?: string };
export function readPrices(typed: Record<number, string>, key: 'unit_cost' | 'price'): { lines: PriceLine[]; bad: number[] } {
  const lines: PriceLine[] = [], bad: number[] = [];
  for (const [id, v] of Object.entries(typed)) {
    const h = parsePrice(v);
    if (h == null) continue;
    if (Number.isNaN(h)) bad.push(Number(id)); else lines.push({ item_id: Number(id), [key]: (h / 100).toFixed(2) });
  }
  return { lines, bad };
}
// "Fill blanks with last purchase price": only items with no price typed and a purchase price
export function fillBlanks(rows: Pick<CostItem, 'id' | 'last_purchase_h'>[], typed: Record<number, string>): { typed: Record<number, string>; n: number } {
  const out = { ...typed }; let n = 0;
  for (const r of rows) if (!(out[r.id] ?? '').trim() && r.last_purchase_h != null) { out[r.id] = (r.last_purchase_h / 100).toFixed(2); n++; }
  return { typed: out, n };
}
export const pctOrDash = (v: number | null | undefined) => (v == null ? '—' : `${v}%`);
