// The books in the app (the website's #/books, #/balance-sheet, #/profit-loss, #/cash-flow, #/trial-balance,
// #/gl-account, #/gl-journal and #/gl-entry/:id): labels, shapes, amounts the way accountants write them, where an
// entry came from, a CSV for the share sheet, and which website links open these native screens.
import type { NativeRoute } from './orders-core';

export const TYPE_LABEL: Record<string, string> = { ASSET: 'Asset', LIABILITY: 'Liability', EQUITY: 'Equity', INCOME: 'Income', COST: 'Cost of sales', EXPENSE: 'Expense' };
export const GRP_LABEL: Record<string, string> = {
  CASH: 'Cash and bank', RECEIVABLE: 'Receivables', INVENTORY: 'Stock', OTHER_CURRENT_ASSET: 'Other current assets', FIXED_ASSET: 'Fixed assets', ACC_DEPR: 'Accumulated depreciation', OTHER_ASSET: 'Other assets',
  PAYABLE: 'Payables', TAX: 'Taxes', OTHER_CURRENT_LIABILITY: 'Other current liabilities', LONG_TERM_LIABILITY: 'Long-term liabilities', CAPITAL: 'Capital', RESERVES: 'Reserves', RETAINED: 'Retained earnings', OWNER: "Owner's account", OPENING: 'Opening balances',
  SALES: 'Sales', OTHER_INCOME: 'Other income', COGS: 'Cost of sales', OPEX: 'Operating expenses', DEPRECIATION: 'Depreciation', FINANCE: 'Finance costs', ZAKAT: 'Zakat',
};
export const GL_KIND_LABEL: Record<string, string> = { AUTO: 'Automatic', MANUAL: 'Manual journal', OPENING: 'Opening balance' };
export const SOURCE_LABEL: Record<string, string> = {
  SR: 'Supplier delivery', GI: 'Branch orders', RS: 'Receiving difference', SC: 'Stock count', SCO: 'Opening stock count', ADJ: 'Write-off or return', PB: 'Production', RV: 'Cost price change',
  BW: 'Branch waste', BT: 'Branch transfer', BSM: 'Branch shelf stock', PRV: 'VAT on a payment request', PRP: 'Supplier payment', MJ: 'Maintenance bill', MP: 'Maintenance parts', RO: 'Recurring bill', ROP: 'Recurring payment', ROPX: 'Payment reversed',
  BL: 'Bank line', PC: 'Petty cash', CI: 'Customer invoice', CR: 'Money received', FAA: 'Asset bought', FAD: 'Depreciation', FAX: 'Asset sold or written off', VATS: 'VAT return filed', VATP: 'VAT paid',
};
// the profit and loss, top to bottom: sections and the subtotals between them
export type PlStep = { sec: string } | { line: string; label: string };
export const PL_ORDER: PlStep[] = [{ sec: 'SALES' }, { sec: 'COGS' }, { line: 'gross_profit', label: 'Gross profit' }, { sec: 'OPEX' }, { sec: 'DEPRECIATION' }, { line: 'operating_profit', label: 'Operating profit' },
  { sec: 'OTHER_INCOME' }, { sec: 'FINANCE' }, { line: 'before_zakat', label: 'Profit before zakat' }, { sec: 'ZAKAT' }, { line: 'net_profit', label: 'Net profit' }];
export const CF_GROUP: Record<string, string> = { OPERATING: 'From running the business', INVESTING: 'From equipment and other assets', FINANCING: 'From owners and loans' };
export const BOOKS_ROLES = ['ACCOUNTANT', 'CFO', 'ADMIN'];
export const canBook = (role?: string) => role === 'ACCOUNTANT' || role === 'CFO';

// ── shapes ──
export interface Acc { id?: number; account_id?: number | null; code?: string; name_en?: string; name_ar?: string | null; type?: string; grp?: string; active?: number }
export interface Options { branches: { id: number; branch_code: string; branch_name: string }[]; accounts: (Acc & { id: number })[]; today: string }
export interface Month { month: string; sales_h: number; other_income_h: number; cost_h: number; expenses_h: number; profit_h: number }
export interface BooksDash {
  today: string; month: string; sales_link: boolean;
  kpi: { cash_h: number; clearing_h: number; receivables_h: number; payables_h: number; vat_h: number; stock_h: number; fixed_assets_h: number; equity_h: number };
  this_month: Month; last_month: Month; trend: Month[]; top_costs: (Acc & { id: number; s: number })[]; cash: (Acc & { balance_h: number })[];
  pending: { journals: number; petty: number }; health: { month: string; open: number; locked: boolean } | null;
}
export interface BsRow extends Acc { values: number[]; virtual?: boolean }
export interface BalanceSheet { dates: string[]; fy_start: string; sections: { key: string; label: string; side: 'A' | 'L' | 'E'; rows: BsRow[]; totals: number[] }[]; totals: { assets_h: number[]; liabilities_h: number[]; equity_h: number[]; difference_h: number[] } }
export interface PlCol { key: string; label: string; from: string; to: string; branch_id?: number | string }
export interface ProfitLoss { by: string; sales_link: boolean; columns: PlCol[]; sections: { key: string; label: string; rows: BsRow[]; totals: number[] }[]; lines: Record<string, number[]> }
export interface CashFlow { opening_h: number; opening_entries_h: number; closing_h: number; net_h: number; check_h: number; groups: { key: string; rows: { key: string; label: string; amount_h: number }[]; total_h: number }[]; accounts: (Acc & { opening_h: number; closing_h: number })[] }
export interface TbRow extends Acc { opening_h: number; debit_h: number; credit_h: number; closing_h: number }
export interface TrialBalance { balanced: boolean; fy_start: string; rows: TbRow[]; totals: { opening_dr_h: number; opening_cr_h: number; debit_h: number; credit_h: number; closing_dr_h: number; closing_cr_h: number } }
export interface LedgerRow { entry_id: number; d: string; ref: string | null; memo: string | null; party_name: string | null; line_memo: string | null; branch_name: string | null; cc_code: string | null; amount_h: number; balance_h: number }
export interface Ledger { account: Acc & { id: number }; opening_h: number; closing_h: number; rows: LedgerRow[]; totals: { debit_h: number; credit_h: number }; more: boolean }
export interface JEntry { id: number; entry_date: string; ref: string | null; memo: string | null; kind: string; source: string | null; journal_id: number | null; seq: number | null; total_h: number }
export interface Journal { rows: JEntry[]; more: boolean; offset: number }
export interface EntryLine extends Acc { amount_h: number; branch_name: string | null; warehouse_name: string | null; cc_code: string | null; party_name: string | null; memo: string | null; vat_box: string | null; base_h: number | null }
export interface Entry extends JEntry { journal_number: string | null; locked: boolean; lines: EntryLine[] }

export const accName = (a: Acc | null | undefined, lang: string) => (a ? (lang === 'ar' && a.name_ar ? a.name_ar : a.name_en) || '' : '');
export const accLabel = (a: Acc | null | undefined, lang: string) => (a ? `${a.code ? `${a.code} · ` : ''}${accName(a, lang)}` : '');
// riyals from halalas with thousands commas (as me-core's sar, kept here so the tests run without the app)
const sar = (h: number) => { const [i, d] = (Math.abs(h) / 100).toFixed(2).split('.'); return `${h < 0 ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${d}`; };
// credits and negatives in brackets, as accountants write them
export const amt = (h: number | null | undefined) => (h == null ? '—' : h < 0 ? `(${sar(-h)})` : sar(h));
export const amtOrBlank = (h: number | null | undefined) => (h ? amt(h) : '—');
export const drCr = (h: number): [number, number] => [h > 0 ? h : 0, h < 0 ? -h : 0];
export const firstOfMonth = (d: string) => `${d.slice(0, 7)}-01`;
export const monthEnd = (m: string) => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
export const pct = (part: number, whole: number) => (whole ? `${((part * 100) / whole).toFixed(1)}%` : '');
export const sourceLabel = (e: { journal_id: number | null; kind: string; source: string | null }) =>
  (e.journal_id || e.kind !== 'AUTO' ? GL_KIND_LABEL[e.kind] ?? e.kind : SOURCE_LABEL[String(e.source ?? '').split(':')[0]] ?? 'Automatic');

// Where an automatic entry came from, as a website link (the app opens it natively where it can).
export function sourceLink(e: { journal_id: number | null; source: string | null }): string {
  if (e.journal_id) return `#/journals/${e.journal_id}`;
  const [k, a] = String(e.source ?? '').split(':');
  return ({ SR: `#/invoices/${a}`, PRV: `#/requests/${a}`, PRP: `#/requests/${a}`, MJ: `#/maintenance/${a}`, MP: '#/maint-costs', RO: `#/due-payments/${a}`, BL: `#/bank/lines/${a}`, PC: '#/petty',
    CI: `#/cust-invoices/${a}`, CR: '#/receivables?tab=receipts', FAA: `#/fixed-assets/${a}`, FAX: `#/fixed-assets/${a}`, FAD: '#/fixed-assets', VATS: '#/vat', VATP: '#/vat', LWD: '#/lazywait', LWC: '#/lazywait?tab=closings',
    GI: '#/summary', BSM: '#/branch-stock', BW: '#/branch-stock?tab=waste', BT: '#/branch-stock?tab=transfers', SC: '#/inventory', SCO: '#/inventory', PB: '#/yield', ADJ: '#/losses', RS: '#/losses', RV: '#/costs' } as Record<string, string>)[k] ?? '';
}

// a table as CSV (Excel opens it), amounts in riyals with two decimals
export const sarNum = (h: number | null | undefined) => (h == null ? '' : (h / 100).toFixed(2));
export function csvOf(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

// Website links that open these screens natively (finance roles only).
export function booksRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!BOOKS_ROLES.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  const params = Object.fromEntries(new URLSearchParams(q));
  const m = path.match(/^#\/gl-entry\/(\d+)$/);
  if (m) return { pathname: '/books/entry/[id]', params: { id: m[1] } };
  const to = ({ '#/books': '/books', '#/balance-sheet': '/books/balance-sheet', '#/profit-loss': '/books/profit-loss', '#/cash-flow': '/books/cash-flow',
    '#/trial-balance': '/books/trial-balance', '#/gl-account': '/books/account', '#/gl-journal': '/books/journal' } as Record<string, string>)[path];
  return to ? { pathname: to, params } : null;
}
