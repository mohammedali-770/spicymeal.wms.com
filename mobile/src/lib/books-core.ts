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
  SOI: 'Supplier opening balance', BW: 'Branch waste', BT: 'Branch transfer', BTL: 'Stock lost between branches', BSM: 'Branch shelf stock', PRV: 'VAT on a payment request', PRP: 'Supplier payment', MJ: 'Maintenance bill', MP: 'Maintenance parts', RO: 'Recurring bill', ROS: 'Month of a bill paid ahead', RPO: 'Paid before the books started', RPS: 'Month of a bill paid ahead', ROP: 'Recurring payment', ROPX: 'Payment reversed',
  BL: 'Bank line', PC: 'Petty cash', CI: 'Customer invoice', CR: 'Money received', CF: 'Money paid back to a customer', FAA: 'Asset bought', FAD: 'Depreciation', FAX: 'Asset sold or written off', VATS: 'VAT return filed', VATP: 'VAT paid',
};
// the profit and loss, top to bottom: sections and the subtotals between them
export type PlStep = { sec: string } | { line: string; label: string };
export const PL_ORDER: PlStep[] = [{ sec: 'SALES' }, { sec: 'COGS' }, { line: 'gross_profit', label: 'Gross profit' }, { sec: 'OPEX' }, { sec: 'DEPRECIATION' }, { line: 'operating_profit', label: 'Operating profit' },
  { sec: 'OTHER_INCOME' }, { sec: 'FINANCE' }, { line: 'before_zakat', label: 'Profit before zakat' }, { sec: 'ZAKAT' }, { line: 'net_profit', label: 'Net profit' }];
export const CF_GROUP: Record<string, string> = { OPERATING: 'From running the business', INVESTING: 'From equipment and other assets', FINANCING: 'From owners and loans' };
export const BOOKS_ROLES = ['ACCOUNTANT', 'CFO', 'ADMIN'];
export const canBook = (role?: string) => role === 'ACCOUNTANT' || role === 'CFO';

// ── shapes ──
export interface Acc { id?: number; account_id?: number | null; code?: string; name_en?: string; name_ar?: string | null; type?: string; grp?: string; active?: number; sys_key?: string | null }
export interface Options { branches: { id: number; branch_code: string; branch_name: string }[]; accounts: (Acc & { id: number })[]; today: string;
  zatca?: ZiMode; categories?: { id: number; parent_id: number | null; name_en: string; name_ar: string | null }[]; suppliers?: { id: number; name: string }[] }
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
  return ({ SOI: '#/opening-balances', SR: `#/invoices/${a}`, PRV: `#/requests/${a}`, PRP: `#/requests/${a}`, MJ: `#/maintenance/${a}`, MP: '#/maint-costs', RO: `#/due-payments/${a}`, ROS: `#/due-payments/${a}`, RPO: `#/recurring/${a}`, RPS: `#/recurring/${a}`, BL: `#/bank/lines/${a}`, PC: '#/petty',
    CI: `#/cust-invoices/${a}`, CR: '#/receivables?tab=receipts', CF: '#/receivables?tab=receipts', FAA: `#/fixed-assets/${a}`, FAX: `#/fixed-assets/${a}`, FAD: '#/fixed-assets', VATS: '#/vat', VATP: '#/vat', LWD: '#/lazywait', LWC: '#/lazywait?tab=closings',
    GI: '#/summary', BSM: '#/branch-stock', BW: '#/branch-stock?tab=waste', BT: '#/branch-stock?tab=transfers', BTL: '#/branch-stock?tab=transfers', SC: '#/inventory', SCO: '#/inventory', PB: '#/yield', ADJ: '#/losses', RS: '#/losses', RV: '#/costs' } as Record<string, string>)[k] ?? '';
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
  const ci = path.match(/^#\/cust-invoices\/(\d+)$/);
  if (ci) return { pathname: '/books/cust-invoice/[id]', params: { id: ci[1] } };
  if (path === '#/cust-invoices/new') return canBook(role) ? { pathname: '/books/cust-invoice-new', params } : { pathname: '/books/customers', params: { tab: 'invoices' } };
  const cu = path.match(/^#\/customers\/(\d+)$/);
  if (cu) return { pathname: '/books/customer/[id]', params: { ...params, id: cu[1] } };
  const fa = path.match(/^#\/fixed-assets\/(\d+)$/);
  if (fa) return { pathname: '/books/asset/[id]', params: { id: fa[1] } };
  const j = path.match(/^#\/journals\/(\d+)$/);
  if (j) return { pathname: '/books/jv/[id]', params: { id: j[1] } };
  if (path === '#/journals/new') return canBook(role) ? { pathname: '/books/jv-new', params } : { pathname: '/books/journals', params: {} };
  // Month-End is for accounts and the CFO; the till screens for those who see at least one of their tabs
  if (path === '#/periods') return canBook(role) ? { pathname: '/books/periods', params } : null;
  if (path === '#/lazywait') {
    const tabs = lwTabs(role);
    if (!tabs.length) return null;
    // bringing in a file and the setup are the CFO's and the administrator's
    if (params.tab === 'import' || params.tab === 'setup') return role === 'ACCOUNTANT' ? { pathname: '/books/lazywait', params: { tab: tabs[0][0] } } : { pathname: `/books/lazywait-${params.tab}`, params: {} };
    if (params.tab && !tabs.some(([k]) => k === params.tab)) return { pathname: '/books/lazywait', params: { ...params, tab: tabs[0][0] } };
    return { pathname: '/books/lazywait', params };
  }
  const to = ({ '#/books': '/books', '#/balance-sheet': '/books/balance-sheet', '#/profit-loss': '/books/profit-loss', '#/cash-flow': '/books/cash-flow',
    '#/trial-balance': '/books/trial-balance', '#/gl-account': '/books/account', '#/gl-journal': '/books/journal',
    '#/branch-results': '/books/branch-results', '#/profit-plan': '/books/profit-plan', '#/parties': '/books/parties', '#/party': '/books/party', '#/vat': '/books/vat',
    '#/journals': '/books/journals', '#/chart': '/books/chart', '#/gl-mappings': '/books/settings', '#/bank-book': '/books/bank-book', '#/books-check': '/books/check',
    '#/petty': '/books/petty', '#/fixed-assets': '/books/fixed-assets', '#/receivables': '/books/customers' } as Record<string, string>)[path];
  return to ? { pathname: to, params } : null;
}

// ── manual journals ──
export const JV_STATE: Record<string, [string, 'warn' | 'ok' | 'bad' | 'plain']> = { PENDING: ['Waiting for the CFO', 'warn'], POSTED: ['Posted', 'ok'], RETURNED: ['Returned', 'bad'], WITHDRAWN: ['Withdrawn', 'plain'] };
export interface JvRow { id: number; number: string; kind: string; entry_date: string; memo: string; status: string; total_h: number; created_by_name?: string | null; reversal_of: number | null; reversed_by: number | null }
export interface Jv extends JvRow {
  created_at: string; decided_at: string | null; decided_by_name: string | null; decision_note: string | null; reversal_of_number: string | null; reversed_by_number: string | null;
  lines: (Acc & { amount_h: number; branch_name: string | null; party_name: string | null; memo: string | null })[]; can: { decide: boolean; withdraw: boolean; reverse: boolean };
}
export interface JvLine { account_id: string; debit: string; credit: string; branch_id: string; memo: string }
// "1,234.5" or "1234.50" in halalas; anything else is not a number
export function parseSar(v: string): number | null {
  const s = String(v ?? '').replace(/[,٬\s]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.');
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(Number(s) * 100);
}
export function jvTotals(lines: JvLine[]) {
  let dr = 0, cr = 0, bad = false;
  for (const l of lines) { const d = parseSar(l.debit), c = parseSar(l.credit); if (Number.isNaN(d) || Number.isNaN(c)) bad = true; dr += d || 0; cr += c || 0; }
  return { dr, cr, bad, balanced: !bad && dr === cr && dr > 0 };
}
// the server reads plain digits only, so an amount typed with Arabic digits goes as "300.00"
const sendSar = (v: string) => { const h = parseSar(v); return h == null || Number.isNaN(h) ? v.trim() : (h / 100).toFixed(2); };
export const jvSend = (lines: JvLine[]) => lines.filter((l) => l.account_id || l.debit.trim() || l.credit.trim())
  .map((l) => ({ account_id: l.account_id, debit: sendSar(l.debit), credit: sendSar(l.credit), branch_id: l.branch_id || null, memo: l.memo.trim() }));

// ── chart of accounts, settings, bank lines to book ──
export interface ChartAcc extends Acc { id: number; type: string; grp: string; active: number; lines: number; balance_h: number; system: boolean; note: string | null }
export interface Chart { types: string[]; groups: Record<string, string[]>; accounts: ChartAcc[] }
export interface Mappings {
  fy_start_month: number;
  categories: { id: number; parent_id: number | null; name_en: string; name_ar: string | null; active: number; account_id: number | null; default_account_id: number | null }[];
  cost_centers: { id: number; code: string; name: string; branch: string | null; active: number; branch_id: number | null; set: boolean }[];
  paid_from: { text: string; payments: number; total_h: number; account_id: number | null; set: boolean }[];
}
export interface BankBook {
  lines: { id: number; account_name: string; txn_date: string; description: string; amount_h: number; full_h?: number; direction: 'DEBIT' | 'CREDIT'; reference: string | null }[];
  booked: { line_id: number; kind: 'ACCOUNT' | 'REQUEST' | 'IGNORE'; txn_date: string; description: string; amount_h: number; direction: string; acc_code: string | null; name_en: string | null; name_ar: string | null; pr_id: number | null; pr_number: string | null; note: string | null; rule_id: number | null; by_name: string | null }[];
  rules: { id: number; contains: string; direction: 'ANY' | 'DEBIT' | 'CREDIT'; account_id: number; active: number; acc_code: string; name_en: string; name_ar: string | null }[];
  requests: { id: number; number: string; total_h: number; paid_date: string; pay_supplier_name: string | null }[];
}
export const RULE_DIR: Record<string, string> = { ANY: 'Both', DEBIT: 'Money out', CREDIT: 'Money in' };
// a bank line can be booked to any account except a bank account itself
export const bookable = (a: Acc) => a.grp !== 'CASH' || !String(a.sys_key ?? '').startsWith('BANK:');

// ── the books check ──
export interface Check { key: string; ok: boolean; text: string; count?: number; amount_h?: number; link?: string | null; info?: boolean }
export interface Health { month: string; locked: boolean; open: number; checks: Check[] }
// The server writes each check in English with its numbers inside; the app words it itself so it can be translated.
// Returns [phrase, values] for t(); an unknown check keeps the server's words.
export function checkPhrase(c: Check, month: string): [string, Record<string, string | number>] {
  const n = c.count ?? 0;
  const v = { n, month };
  const dates = c.text.match(/\d{4}-\d{2}-\d{2}/g) ?? [];
  const P: Record<string, [string, string]> = {
    journals: ['{n} journal(s) waiting for the CFO', 'No journals waiting for the CFO'],
    petty: ['{n} petty cash record(s) waiting for accounts', 'No petty cash waiting'],
    gov_fees: ['{n} government fee(s) waiting to be posted to the books', 'No government fees waiting to be posted'],
    bank: ['{n} bank line(s) not yet in the books', 'Every bank line is in the books'],
    clearing: ['Payments recorded without a known bank account', 'Every payment is tied to a bank or cash account'],
    unpriced: ['{n} delivery(ies) in {month} without prices (booked at cost price until priced)', 'Every delivery in {month} has prices'],
    costs: ['{n} item(s) moved without a cost price', 'Every item that moved has a cost price'],
    invoices: ['{n} supplier invoice(s) in {month} not checked yet', 'Supplier invoices in {month} are checked'],
    branch_counts: ['{n} branch(es) with no stock count in {month}: their shelf stock keeps the earlier figure', 'Every branch that received stock counted it in {month}'],
    estimates: ['{n} recurring bill(s) in {month} booked at the estimate: enter the real bill', 'Recurring bills in {month} have their real amounts'],
    cc_branch: ['{n} cost center(s) not tied to a branch (their costs show under head office)', 'Cost centers are tied to branches'],
    stock_value: ['Stock in the books differs from the Stock Value report (stock dated back, or items without a cost price)', 'Stock in the books agrees with the Stock Value report'],
    opening: ['Opening balances are waiting to be moved to capital and retained earnings', 'Opening balances are cleared'],
    till_sales: ['{n} branch day(s) in {month} with no till sales from LazyWait yet (the CFO brings them in)', 'Till sales from LazyWait are in for every branch day of {month}'],
  };
  if (c.key === 'vat' && dates.length >= 2) {
    const w = { from: dates[0] ?? '', to: dates[1] ?? '', due: dates[2] ?? '' };
    if (/is recorded/.test(c.text)) return ['VAT return for {from} to {to} is recorded', w];
    if (/^No VAT/.test(c.text)) return ['No VAT in {from} to {to}', w];
    return ['VAT return for {from} to {to} is not recorded yet (due {due})', w];
  }
  const p = P[c.key];
  return p ? [c.ok ? p[1] : p[0], v] : [c.text, {}];
}

// ── branch results, profit plan, balances, VAT ──
export const BR_COSTS: [string, string][] = [['food_h', 'Food sent'], ['stock_change_h', 'Shelf stock change'], ['waste_h', 'Waste'], ['short_h', 'Short on delivery'], ['maintenance_h', 'Maintenance'], ['depreciation_h', 'Depreciation'], ['other_h', 'Other costs']];
export interface BranchRow { branch_id: number | null; branch_name: string | null; sales_h: number; total_cost_h: number; result_h: number; food_cost_pct: number | null; [k: string]: number | string | null }
export interface BranchResults { sales_link: boolean; rows: BranchRow[] }
export interface PlanRow extends Acc { account_id: number; type: string; budget: (number | null)[]; actual: number[]; budget_total_h: number; actual_total_h: number }
export interface Plan { year: number; branch_id: number | null; months: string[]; rows: PlanRow[]; can_edit: boolean }
// how far the actual is from the budget, "better" when it is (income above, costs below)
export function planGap(budget: number | null, actual: number, income: boolean): { h: number; better: boolean } | null {
  if (budget == null) return null;
  const d = income ? actual - budget : budget - actual;
  return { h: d, better: d >= 0 };
}
export interface Party { party: string; name: string; net_h: number }
export interface Parties { date: string; suppliers: Party[]; customers: Party[] }
export interface PartyLedger { party: string; name: string; to: string; opening_h: number; closing_h: number; rows: (LedgerRow & Acc)[] }
export interface VatFigures { sales_std_base_h: number; sales_std_vat_h: number; sales_zero_base_h: number; sales_adj_vat_h: number; output_h: number; purch_std_base_h: number; purch_std_vat_h: number; purch_adj_vat_h: number; input_h: number; net_h: number }
export interface VatReturnRow { id: number; period_from: string; period_to: string; filed_date: string; reference: string | null; net_h: number; status: string; cancel_reason: string | null; paid_date: string | null; due_date: string; paid_code: string | null; paid_en: string | null; paid_ar: string | null }
export interface Vat {
  period: { from: string; to: string; due_date: string; kind: 'QUARTER' | 'MONTH' }; figures: VatFigures; sales_link: boolean;
  filed: { filed_date: string; reference: string | null } | null; can: { file: boolean };
  docs: { entry_id: number; date: string; ref: string | null; side: 'SALES' | 'PURCHASES'; memo: string | null; base_h: number | null; vat_h: number }[];
  returns: VatReturnRow[];
}

// ── petty cash ──
export const PC_KIND: Record<string, string> = { TOPUP: 'Top-up', EXPENSE: 'Spending', COUNT: 'Cash count', RETURN: 'Money taken back' };
export const PC_STATE: Record<string, [string, 'warn' | 'ok' | 'bad' | 'plain']> = { PENDING: ['Waiting for a second person', 'warn'], POSTED: ['Posted', 'ok'], RETURNED: ['Returned', 'bad'], CANCELLED: ['Cancelled', 'plain'] };
export const PC_TITLE: Record<string, string> = { EXPENSE: 'Record spending', COUNT: 'Count the box', TOPUP: 'Top up a box', RETURN: 'Take money back' };
export interface PcBox { id: number; name: string; branch_name: string | null; float_h: number; low_h: number; active: number; balance_h: number; pending: number; pending_h: number; low: boolean; topup_needed_h: number; last_count?: string | null }
export interface PcMove {
  id: number; code: string; box_id: number; box_name: string; kind: string; move_date: string; amount_h: number; vat_h: number | null; book_h: number | null; status: string; description: string | null;
  category_en: string | null; category_ar: string | null; receipt_no: string | null; decision_note: string | null; created_by: number | null; created_by_name: string | null; photos: number; hr_ref: string | null;
}
// money out of the box shows as a minus
export const pcSigned = (m: { kind: string; amount_h: number }) => (m.kind === 'EXPENSE' || m.kind === 'RETURN' ? -m.amount_h : m.amount_h);
// a cash count against what the books said: null when it matches or there is nothing to compare
export function countGap(m: { kind: string; amount_h: number; book_h: number | null }): { short: boolean; h: number } | null {
  if (m.kind !== 'COUNT' || m.book_h == null || m.amount_h === m.book_h) return null;
  return { short: m.amount_h < m.book_h, h: Math.abs(m.amount_h - m.book_h) };
}
// what a person may do with a petty cash record: another accountant or the CFO posts it, never the person who recorded it;
// only the CFO cancels a posted one, and the cash of an HR record is not cancelled here
export function pcCan(m: { status: string; kind: string; photos: number; created_by?: number | null; hr_ref?: string | null }, role?: string, me?: number) {
  const acc = role === 'ACCOUNTANT', cfo = role === 'CFO';
  return { decide: (acc || cfo) && m.status === 'PENDING' && (me == null || m.created_by !== me), cancel: (acc && (m.status === 'PENDING' || m.status === 'RETURNED')) || (cfo && m.status === 'POSTED' && !m.hr_ref),
    photo: acc && m.kind === 'EXPENSE' && m.status !== 'CANCELLED' && m.photos < 3 };
}

// ── fixed assets ──
export const FA_CAT: Record<string, string> = { VEHICLES: 'Vehicles', KITCHEN: 'Kitchen equipment', FURNITURE: 'Furniture and fittings', IT: 'Computers and devices', LEASEHOLD: 'Shop fit-out', OTHER: 'Other equipment' };
export const FA_LOC: Record<string, string> = { HEAD_OFFICE: 'Head office', WAREHOUSE: 'Warehouse', FACTORY: 'Factory' };
export const FA_FUND: Record<string, string> = { SUPPLIER: 'Bought on credit from a supplier', PAID: 'Paid from a bank or cash account', OPENING: 'Already owned when the books started' };
export const FA_STATE: Record<string, [string, 'warn' | 'ok' | 'bad' | 'plain']> = { IN_USE: ['In use', 'ok'], DISPOSED: ['Sold or written off', 'plain'], CANCELLED: ['Cancelled', 'bad'] };
export interface FaAsset {
  id: number; code: string; name: string; category: string; status: string; branch_id: number | null; branch_name: string | null; location: string | null; acquired_date: string; life_months: number;
  cost_h: number; vat_h: number; salvage_h: number; opening_accum_h: number; accumulated_h: number; book_value_h: number; monthly_h: number; fully_depreciated: boolean;
  funding: string; supplier_id: number | null; supplier_name: string | null; paid_account_id: number | null; paid_code: string | null; paid_en: string | null; paid_ar: string | null;
  invoice_no: string | null; maint_asset_id: number | null; maint_asset_name: string | null; notes: string | null; disposed_date: string | null; disposal_proceeds_h: number | null; disposal_note: string | null;
}
export interface FaList { assets: FaAsset[]; by_category: { category: string; count: number; book_value_h: number }[]; maint_assets: { id: number; name: string }[] }
export interface FaDetail extends FaAsset { schedule: { month: string; amount_h: number; accumulated_h: number; book_value_h: number; booked: boolean }[]; can: { edit: boolean; dispose: boolean; cancel: boolean } }

// ── customers (receivables) ──
export const AR_TABS: [string, string][] = [['customers', 'Customers'], ['invoices', 'Invoices'], ['receipts', 'Money received'], ['aging', 'Aging']];
export const AGING: [string, string][] = [['current', 'Not due yet'], ['d30', '1–30 days late'], ['d60', '31–60 days'], ['d90', '61–90 days'], ['older', 'Over 90 days']];
export const ST_KIND: Record<string, string> = { INVOICE: 'Invoice', CREDIT: 'Credit note', RECEIPT: 'Money received', REFUND: 'Money paid back' };
// a customer's tax details (missing on a server from before the ERP made the tax invoices)
export interface TaxDetails { name_ar?: string | null; id_type?: string | null; id_no?: string | null; street?: string | null; building?: string | null; district?: string | null; city?: string | null; postal_code?: string | null }
export interface Customer extends TaxDetails {
  id: number; name: string; vat_number: string | null; cr_number: string | null; contact_name: string | null; phone: string | null; email: string | null; address: string | null;
  credit_days: number | null; credit_limit_h: number | null; active: number; owed_h: number; overdue_h: number; open_invoices: number;
  zatca_missing?: string[] | null; zatca_mode?: ZiMode; // what ZATCA would refuse, and whether it clears invoices from here
}
export interface CustInvoiceRow { id: number; number: string; kind: string; status: string; invoice_date: string; due_date: string | null; customer_id: number; customer_name: string; einvoice_no: string | null; subtotal_h: number; vat_h: number; total_h: number; open_h: number; overdue: boolean; zatca?: { status: string; test: boolean } | null }
export interface CustLine { description: string; quantity: number; unit_price_h: number; vat_rate_bp: number; amount_h: number; vat_h: number }
export interface Company { company_name?: string; company_name_ar?: string; address?: string; phone?: string; email?: string; cr_number?: string; vat_number?: string; vat_rate_bp: number }
export interface CustInvoice extends Omit<CustInvoiceRow, 'zatca'> {
  zatca?: Zi; // missing on a server from before the ERP made the tax invoices
  lines: CustLine[]; notes: string | null; branch_name: string | null; credit_of: number | null; credit_of_number: string | null; cancel_reason: string | null;
  receipts: { id: number; number: string; receipt_date: string; status: string; amount_h: number }[]; credits: { id: number; number: string; invoice_date: string; total_h: number; status: string }[];
  creditable_h?: number; company: Company; customer: Customer; can: { cancel: boolean; credit: boolean; return_goods?: boolean };
  // goods sold straight from the warehouse or factory: the sale behind this invoice
  sale?: { id: number; number: string; source_code: string; source_name: string; lines: { item_id: number; item_code: string; item_name: string; quantity: number; returned: number; unit_price_h: number }[] } | null;
}
export interface CustReceipt { id: number; number: string; receipt_date: string; customer_id: number; customer_name: string; amount_h: number; allocated_h: number; refunded_h?: number; status: string; reference: string | null; account_code: string; account_en: string; account_ar: string | null }
export interface AgingRow { customer_id: number; customer_name: string; total_h: number; unapplied_h: number; current: number; d30: number; d60: number; d90: number; older: number }
export interface Aging { date: string; rows: AgingRow[]; totals: Record<string, number> }
export interface Statement { customer: Customer; from: string | null; to: string; opening_h: number; closing_h: number; moves: { date: string; ref: string; kind: string; id: number; amount_h: number; balance_h: number; einvoice_no?: string | null; reference?: string | null }[]; company: Company }
// ── invoices to companies and ZATCA (the server's src/einvoice.js) ──
// 'real': ZATCA accepts every invoice from here. 'test': linked to its test system. 'off': made in the other e-invoicing system.
export type ZiMode = 'off' | 'test' | 'real';
export interface Zi { mode: ZiMode; elsewhere?: boolean; status: string | null; test: boolean; messages: string[]; missing: string[] | null; can_send: boolean; last_day: string; late: boolean; html: string | null }
export const CUST_ID: [string, string][] = [['', 'None'], ['700', 'Unified number (700)'], ['NAT', 'National ID'], ['IQA', 'Iqama'], ['TIN', 'Tax number (TIN)'], ['MOM', 'MOMRAH licence'], ['MLS', 'MHRSD licence'], ['SAG', 'MISA licence'], ['GCC', 'GCC ID'], ['PAS', 'Passport'], ['OTH', 'Other']];
export const CUST_NOTE = 'A tax invoice to a company needs its name in Arabic, its VAT number (or another ID) and its full national address. Copy them from the company’s tax certificate and national address.';
export const CI_TYPED = 'Make the official e-invoice in the e-invoicing system and keep its number here.', CI_REAL = 'The tax invoice goes to ZATCA by itself. Give it to the customer after ZATCA has accepted it.';
export const ZI_WORD: Record<string, [string, 'ok' | 'bad' | 'plain']> = { PENDING: ['Waiting for ZATCA', 'plain'], CLEARED: ['Accepted by ZATCA', 'ok'], WARNING: ['Accepted with a warning', 'ok'], REJECTED: ['Refused by ZATCA', 'bad'] };
// the comma is the one of the address's own language
export const custAddress = (c: TaxDetails & { address?: string | null }) =>
  [[c.building, c.street].filter(Boolean).join(' '), c.district, [c.city, c.postal_code].filter(Boolean).join(' '), c.address].filter((w): w is string => !!w).reduce((s, w) => (s ? `${s}${arabic(s) ? '، ' : ', '}${w}` : w), '');
export const arabic = (s: string) => /[\u0600-\u06ff]/.test(s);
/** Where an invoice stands with ZATCA. official: the real tax invoice. waits: it is not the customer's yet, so it is not shared. */
export function ziState(i: Pick<CustInvoice, 'status' | 'einvoice_no' | 'zatca'> & { kind?: string }, acc = true): { official: boolean; waits: boolean; note: { tone: 'ok' | 'warn' | 'bad' | 'info'; phrase: string; next?: string } | null } {
  const z = i.zatca;
  if (!z) return { official: false, waits: false, note: null };
  const cleared = z.status === 'CLEARED' || z.status === 'WARNING', official = cleared && !z.test, waits = z.mode === 'real' && !official && !i.einvoice_no && !z.elsewhere, cn = i.kind === 'CREDIT';
  if (i.status === 'CANCELLED' || (z.mode === 'off' && !z.status)) return { official, waits, note: null };
  const note = (tone: 'ok' | 'warn' | 'bad' | 'info', phrase: string, next?: string) => ({ official, waits, note: next ? { tone, phrase, next } : { tone, phrase } });
  if (z.status === 'REJECTED') return note('bad', z.test ? (cn ? 'ZATCA’s test system refused this credit note.' : 'ZATCA’s test system refused this invoice.') : cn ? 'ZATCA refused this credit note, so the customer does not have it yet.' : 'ZATCA refused this invoice, so the customer does not have it yet.',
    z.mode === 'off' ? undefined : acc ? 'Put right what it names, then send it again.' : 'Accounts put right what it names, then send it again.');
  if (z.status === 'PENDING') return note('warn', z.test ? 'Waiting for ZATCA’s test system' : cn ? 'Waiting for ZATCA. Give the credit note to the customer only after ZATCA has accepted it. The ERP keeps trying by itself.' : 'Waiting for ZATCA. Give the invoice to the customer only after ZATCA has accepted it. The ERP keeps trying by itself.');
  if (cleared) return note('ok', z.test ? (cn ? 'ZATCA’s test system accepted this credit note. Nothing is reported for tax.' : 'ZATCA’s test system accepted this invoice. Nothing is reported for tax.')
    : z.status === 'WARNING' ? (cn ? 'ZATCA accepted this credit note with a warning' : 'ZATCA accepted this invoice with a warning') : cn ? 'ZATCA accepted this credit note' : 'ZATCA accepted this invoice');
  return z.can_send || waits ? note(waits ? 'warn' : 'info', waits ? (cn ? 'This credit note was not sent to ZATCA yet' : 'This invoice was not sent to ZATCA yet') : cn ? 'This credit note was not sent to ZATCA’s test system' : 'This invoice was not sent to ZATCA’s test system') : { official, waits, note: null };
}
/** The tax invoice the server wrote (Arabic and English, with ZATCA's QR code), as a page of its own. */
export const taxPage = (number: string, html: string) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(number)}</title><style>body{font-family:-apple-system,Segoe UI,Arial,sans-serif;margin:0;background:#fff}</style></head><body>${html}</body></html>`;
export interface InvLine { description: string; quantity: string; unit_price: string; vat_rate: string }
// what the invoice comes to, the way the server works it out (each amount rounded, VAT on the sum at each rate)
// a plain number from what was typed: Arabic digits and separators become what the server reads
const plainNum = (v: string) => String(v ?? '').replace(/[,٬\s]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace('٫', '.');
// an empty VAT % is the company's rate (rateBp, in hundredths of a percent), as the server takes it
export function invTotals(lines: InvLine[], rateBp = 1500) {
  let sub = 0, bad = false;
  const at = new Map<number, number>(); // VAT is worked out on the sum of the lines at each rate, as ZATCA does
  const amounts = lines.map((l) => {
    const q = Number(plainNum(l.quantity));
    const p = parseSar(l.unit_price), r = l.vat_rate.trim() ? Number(plainNum(l.vat_rate)) : rateBp / 100;
    if ((l.unit_price.trim() && Number.isNaN(p)) || (l.quantity.trim() && !Number.isFinite(q)) || !Number.isFinite(r)) bad = true;
    const a = Math.round((Number.isFinite(q) ? q : 0) * (p && !Number.isNaN(p) ? p : 0)), rate = Number.isFinite(r) ? r : 0;
    sub += a; at.set(rate, (at.get(rate) ?? 0) + a);
    return a;
  });
  const vat = [...at].reduce((s, [rate, a]) => s + Math.round((a * rate) / 100), 0);
  return { amounts, sub, vat, total: sub + vat, bad };
}
export const invSend = (lines: InvLine[]) => lines.filter((l) => l.description.trim() || l.unit_price.trim()).map((l) => {
  const p = parseSar(l.unit_price);
  return { description: l.description.trim(), quantity: plainNum(l.quantity), unit_price: p == null || Number.isNaN(p) ? l.unit_price.trim() : (p / 100).toFixed(2), vat_rate: plainNum(l.vat_rate) };
});
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
// a printable invoice or credit note (shared as an HTML file to print or save as PDF)
export function invoiceHtml(i: CustInvoice, t: (p: string) => string, ar: boolean): string {
  const c = i.company, credit = i.kind === 'CREDIT', n = (h: number) => sar(h);
  const rows = i.lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="n">${esc(l.quantity)}</td><td class="n">${n(l.unit_price_h)}</td><td class="n">${l.vat_rate_bp / 100}% · ${n(l.vat_h)}</td><td class="n">${n(l.amount_h)}</td></tr>`).join('');
  return `<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(i.number)}</title>
<style>body{font-family:-apple-system,Segoe UI,Arial,sans-serif;color:#222;margin:24px;font-size:13px}h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{padding:6px;border-bottom:1px solid #ddd;text-align:start}.n{text-align:end;white-space:nowrap}.m{color:#666}.top{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}.tot td{font-weight:700}</style></head><body>
<div class="top"><div><b>${esc(c.company_name || 'SpicyMeal')}</b>${c.company_name_ar ? `<div>${esc(c.company_name_ar)}</div>` : ''}<div class="m">${[c.address, c.phone, c.email].filter(Boolean).map(esc).join(' · ')}</div><div class="m">${[c.cr_number ? `CR ${esc(c.cr_number)}` : '', c.vat_number ? `VAT ${esc(c.vat_number)}` : ''].filter(Boolean).join(' · ')}</div></div>
<div><h1>${esc(t(credit ? 'Credit note' : 'Invoice'))}</h1><div>${esc(i.number)}</div><div>${esc(i.invoice_date)}</div></div></div>
<div class="top" style="margin-top:16px"><div><div class="m">${esc(t('Customer'))}</div><b>${esc(i.customer_name)}</b>${i.customer?.vat_number ? `<div>VAT ${esc(i.customer.vat_number)}</div>` : ''}${i.customer && custAddress(i.customer) ? `<div class="m"><bdi>${esc(custAddress(i.customer))}</bdi></div>` : ''}</div>
<div>${credit ? `<div class="m">${esc(t('Against invoice'))}</div><div>${esc(i.credit_of_number ?? '')}</div>` : `<div class="m">${esc(t('Due'))}</div><b>${esc(i.due_date ?? '')}</b>`}${i.einvoice_no ? `<div class="m">${esc(t('E-invoice number'))}</div><div>${esc(i.einvoice_no)}</div>` : ''}</div></div>
<table><thead><tr><th>${esc(t('Description'))}</th><th class="n">${esc(t('Quantity'))}</th><th class="n">${esc(t('Unit price'))}</th><th class="n">${esc(t('VAT'))}</th><th class="n">${esc(t('Amount (SAR)'))}</th></tr></thead><tbody>${rows}
<tr><td colspan="4" class="n">${esc(t('Before VAT'))}</td><td class="n">${n(i.subtotal_h)}</td></tr><tr><td colspan="4" class="n">${esc(t('VAT'))}</td><td class="n">${n(i.vat_h)}</td></tr><tr class="tot"><td colspan="4" class="n">${esc(t('Total'))}</td><td class="n">${n(i.total_h)}</td></tr></tbody></table>
${i.notes ? `<p>${esc(i.notes)}</p>` : ''}${i.status === 'CANCELLED' ? `<p><b>${esc(t('Cancelled'))}</b>: ${esc(i.cancel_reason ?? '')}</p>` : ''}</body></html>`;
}

// ── till sales and till closings from LazyWait (#/lazywait), and Month-End (#/periods) ──
// The CFO, the administrator and (since 27 Dec 2026) the accountants see every tab; accounts also review the till closings.
export const LW_TABS: [string, string][] = [['report', 'Branch report'], ['items', 'Menu items'], ['sales', 'Sales by day'], ['closings', 'Till closings'], ['cashiers', 'Cashiers']];
export const lwTabs = (role?: string) => (role === 'ACCOUNTANT' || role === 'CFO' || role === 'ADMIN' ? LW_TABS : []);
export interface LwBranchOpt { lw_id: string; branch_name: string | null; name_en: string | null; ignored?: boolean | number }
export interface LwPeriod { from: string; to: string; all_branches: LwBranchOpt[] }
export interface LwName { branch_name?: string | null; lw_name?: string | null; name_en?: string | null; lw_branch?: string; matched?: boolean }
export const lwName = (r: LwName) => r.branch_name || r.lw_name || r.name_en || r.lw_branch || '';
export interface LwOverview extends LwPeriod {
  settings: { book: boolean; book_from: string | null }; can: { settings: boolean }; warnings: { kind?: string; text: string; names?: string[] }[];
  last_import: { imported_at: string; date_from: string; date_to: string; source: string } | null;
  totals: { net_h: number; vat_h: number; gross_h: number; orders: number; cash_diff_h: number; gap_h: number; closed_sales_h: number };
  branches: (LwName & { lw_branch: string; days: number; orders: number; net_h: number; vat_h: number; gross_h: number; cash_diff_h: number })[];
  rows: (LwName & { business_date: string; order_count: number; net_h: number; vat_h: number; gross_h: number; gap_h: number; closings: number; closed_sales_h: number; cash_diff_h: number; refund_count: number; refunds_h: number; void_count: number; voids_h: number })[];
}
export interface LwClosing extends LwName {
  closing_id: string; business_date: string; terminal: string | null; opened_at: string | null; closed_at: string | null; cashier: string | null;
  sales_h: number | null; cash_system_h: number | null; cash_counted_h: number | null; cash_diff_h: number | null; cards_system_h: number | null; other_system_h: number | null; app_h?: number;
  tenders: { name: string; amount_h: number }[]; reason: string | null; review: 'OK' | 'HR' | null; review_note: string | null; reviewed_by_name: string | null; reviewed_at: string | null; hr_action: string | null;
}
export interface LwClosings extends LwPeriod { rows: LwClosing[]; can: { review: boolean }; totals: { sales_h: number; short_h: number; over_h: number; todo: number; hr: number } }
export interface LwCashier { cashier: string; watch: boolean; branches: string[]; closings: number; sales_h: number; short_n: number; short_share: number; short_h: number; worst_h: number; over_n: number; over_h: number; no_reason_n: number; hr_n: number; last: string }
export interface LwCashiers extends LwPeriod { rows: LwCashier[] }
export interface LwItem { name: string; units: number; net_h: number; share: number; cum_share: number; avg_h: number; branches: number; change: number | null; refunded: number }
export interface LwItems extends LwPeriod {
  branch: string | null; totals: { count: number; units: number; net_h: number; top_share: number; items_for_80: number; days: number; days_with: number; sales_net_h: number };
  items: LwItem[]; prev: { has: boolean; from: string; to: string }; branches: (LwName & { lw_branch: string; net_h: number; top: { name: string; share: number; units: number }[] })[];
}
export interface LwCell { amount_h: number; orders: number }
export interface LwSplit { pay: Record<string, LwCell>; source: Record<string, LwCell>; type: Record<string, LwCell> }
export interface LwReport extends LwPeriod {
  branch: string | null; columns: { pay: string[]; source: string[]; type: string[] };
  totals: LwSplit & { days: number; detail_days: number; orders: number; net_h: number; vat_h: number; gross_h: number; refunds_h: number; voids_h: number };
  branches: (LwName & LwSplit & { lw_branch: string; days: number; detail_days: number; orders: number; net_h: number; vat_h: number; gross_h: number; refunds_h: number; voids_h: number })[];
  days: (LwSplit & { date: string; orders: number; gross_h: number })[];
}
export const LW_REVIEW: Record<string, [string, 'ok' | 'bad' | 'plain']> = { OK: ['Fine', 'ok'], HR: ['Sent to HR', 'bad'], todo: ['Not reviewed yet', 'plain'] };
// the usual groups the website names (translated); a group the CFO named stays as written
export const LW_GROUPS = ['Cash', 'Geidea', 'Locate', 'Online card', 'Card terminal', 'Coupons', 'Till (walk-in)', 'Call centre', 'Locate app', 'Online ordering', 'Pickup', 'Delivery', 'Delivery (own drivers)', 'Dine in'];
// delivery sales: the "Delivery" order type and the in-house drivers' order types added together
export function lwDelivery(type: Record<string, LwCell>): LwCell | null {
  let out: LwCell | null = null;
  for (const [k, c] of Object.entries(type)) if (/^Delivery/.test(k)) out = out ? { amount_h: out.amount_h + c.amount_h, orders: out.orders + c.orders } : { ...c };
  return out;
}
export const lwAvg = (x: { gross_h: number; orders: number }) => (x.orders ? Math.round(x.gross_h / x.orders) : 0);
// a closing can be reviewed while it has amounts and HR has not acted on it yet
export const lwCanReview = (x: LwClosing) => x.sales_h != null && !x.hr_action;
export const pct1 = (x: number) => `${(100 * x).toFixed(1)}%`;
export const chg = (c: number | null) => (c == null ? '' : `${c > 0 ? '+' : ''}${(100 * c).toFixed(0)}%`);

export interface Period { month: string; future: boolean; current: boolean; locked: boolean; open_orders: number; not_received: number; unchecked_invoices: number;
  locked_at: string | null; locked_by_name: string | null; unlocked_at: string | null; unlocked_by_name: string | null; unlock_reason: string | null;
  reopen?: { id: number; status: 'PENDING' | 'REFUSED'; reason: string; asked_at: string; asked_by_name: string; decided_at: string | null; decided_by_name: string | null; decision_note: string | null } | null }
// what is still open in a month before closing it
export const periodWarnings = (p: Period): [string, number][] =>
  ([['{n} order(s) not accepted', p.open_orders], ['{n} order(s) not received', p.not_received], ['{n} invoice(s) not checked', p.unchecked_invoices]] as [string, number][]).filter(([, n]) => n);
// the server's warnings carry their count in the text: the app words them in either language
export function lwWarning(w: { kind?: string; text: string }): [string, Record<string, number>] {
  const n = Number(/^\d+/.exec(w.text)?.[0] ?? 0);
  if (w.kind === 'UNMATCHED') return ['{n} LazyWait branch(es) are not matched to a branch here', { n }];
  if (w.kind === 'GAP') return ['{n} branch day(s) where gross sales are not net sales plus VAT', { n }];
  return [w.text, {}];
}

// ── bringing in a LazyWait file, and the till setup (the website's #/lazywait?tab=import and ?tab=setup) ──
export interface LwImportRow { id: number; source: string; file_name: string | null; date_from: string; date_to: string; day_count: number; closing_count: number; added_count: number; changed_count: number; imported_at: string; by_name: string | null }
export interface LwCheck {
  saved: boolean;
  summary: { days: number; closings: number; added: number; changed: number; unchanged: number; problems: string[]; date_from: string | null; date_to: string | null };
  branches: { lw_id: string; name_en: string | null; branch_id: number | null; branch_name: string | null; ignored: boolean; new?: boolean; days: number; closings: number; gross_h: number; net_h: number; vat_h: number; cash_diff_h: number }[];
}
export interface LwGroup { name: string; amount_h: number; orders?: number; group: string; default_group: string; changed: boolean }
export interface LwSettings {
  book: boolean; book_from: string | null; first_day: string | null; push_key_at: string | null; can: { settings: boolean };
  tenders: { ref: string; kind: 'CARD' | 'OTHER'; name: string; amount_h: number; account_id: number | null }[];
  defaults: Record<string, Acc & { id: number }>; accounts: (Acc & { id: number })[];
  groups: { pay: LwGroup[]; source: LwGroup[]; type: LwGroup[] };
  branches: { lw_id: string; name_en: string | null; name_ar: string | null; branch_id: number | null; ignored: number | boolean }[];
  our_branches: { id: number; branch_name: string }[];
}
// a LazyWait sales file read on the phone: the JSON in it, or why it is not one
export function readLwFile(text: string): { data: unknown } | { problem: string } {
  try { const data = JSON.parse(text.replace(/^\uFEFF/, '')); return data && typeof data === 'object' && !Array.isArray(data) ? { data } : { problem: 'This file is not a LazyWait sales file' }; }
  catch { return { problem: 'This file is not a LazyWait sales file' }; }
}
// a branch's choice in the setup: a branch id, IGNORE ("not one of our restaurants") or '' (not matched yet)
export const lwBranchChoice = (b: { branch_id: number | null; ignored: number | boolean }) => (b.ignored ? 'IGNORE' : b.branch_id ? String(b.branch_id) : '');
export const lwBranchRows = (branches: LwSettings['branches'], pick: Record<string, string>) =>
  branches.map((b) => { const v = pick[b.lw_id] ?? lwBranchChoice(b); return { lw_id: b.lw_id, ignored: v === 'IGNORE', branch_id: v === 'IGNORE' ? '' : v }; });
// a group typed in Arabic is saved under its English name, so the report shows it in either language
export const lwGroupEn = (typed: string, tr: (s: string) => string) => { const v = typed.trim(); return LW_GROUPS.find((g) => tr(g) === v) ?? v; };
