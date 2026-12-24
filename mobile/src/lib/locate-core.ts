// Locate invoices: what the Locate delivery app charges each branch, checked by the server (the website's
// public/locate.js). Pure functions only, so they can be tested without a phone.
import { amt, csvOf, sarNum } from './books-core.ts';
import { monthName, prevMonth } from './me-core.ts';
import type { Lang } from './i18n';
import type { NativeRoute } from './orders-core';

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';
export type LocKind = 'SALES' | 'PAID' | 'DELIVERY' | 'OTHER' | 'UNKNOWN';
export interface LocFigures {
  net_h: number; sales_h: number; paid_h: number; delivery_h: number; other_h: number; fees_h: number;
  sales_bp: number | null; paid_bp: number | null; all_in_bp: number | null; commission_bp: number | null; delivery_bp: number | null; other_bp: number | null;
}
export interface LocCheck {
  level: 'OVER' | 'ASK'; code: string; amount_h: number | null; charged_bp?: number; agreed_bp?: number; was_bp?: number; was_period?: string;
  charged_h?: number; right_h?: number; line?: string; names?: string[];
}
export interface LocDeal { id: number; from_month: string; sales_bp: number; paid_bp: number; delivery_max_bp: number | null; note: string | null }
export type LocFollow = 'ASKED' | 'SETTLED';
export interface LocRow {
  id: number; branch_id: number; branch_name: string; locate_no: string; period: string; issue_date: string | null; status: 'SAVED' | 'CANCELLED'; cancel_reason: string | null;
  orders_h: number; subtotal_h: number; vat_h: number; total_h: number; figures: LocFigures; checks: LocCheck[]; over_h: number;
  followup: LocFollow | null; followup_note: string | null; deal: LocDeal | null; prev: { id: number; period: string; figures: LocFigures } | null;
}
export type LocTotals = Omit<LocFigures, 'sales_bp' | 'paid_bp'> & { invoices: number; orders_h: number };
export interface LocMonth {
  month: string; months: string[]; rows: LocRow[]; branches: { id: number; branch_name: string }[]; deals: LocDeal[]; deal: LocDeal | null; can: { keep: boolean };
  totals: LocTotals & { over_h: number; asks: number }; missing: string[]; trend: (LocTotals & { month: string })[];
}
export interface LocLine { kind: LocKind; label: string; base_h: number | null; rate_bp: number | null; amount_h: number }
export interface LocInvoice extends LocRow {
  can: { keep: boolean }; has_file: boolean; file_name: string | null; read_from: 'PDF' | 'TYPED'; created_by_name: string; created_at: string;
  lines: LocLine[]; charges: { label: string; count: number; amount_h: number }[]; transactions: { ref: string; type: string; amount_h: number }[];
  statement: { previous_h: number; paid_orders_h: number; transferred_h: number; payable_h: number } | null;
  till: { orders: number; total_h: number } | null; history: { at: string; by_name: string | null; summary: string }[];
}
export interface LocRead {
  readable: boolean; branch_id: number | null; saved_id: number | null; locate_no: string | null; locate_branch: string | null; period: string | null; issue_date: string | null;
  orders_h: number; subtotal_h: number; figures: LocFigures | null;
}

// what each check found, and what to do about it
export const LOC_CHECK: Record<string, [string, string]> = {
  SALES_RATE: ['Sales commission is higher than the agreed deal', 'Ask Locate to correct it.'],
  PAID_RATE: ['Commission on paid orders is higher than the agreed deal', 'Ask Locate to correct it.'],
  LINE_MATH: ['The commission is more than its own percentage gives', 'Ask Locate to correct it.'],
  SALES_BASE: ['Sales commission is charged on more than the orders before VAT', 'Ask Locate to correct it.'],
  PAID_BASE: ['Commission is charged on more than the orders paid in the app', 'Ask Locate to correct it.'],
  DELIVERY_OVER: ['Delivery offers cost more than the agreed limit', 'Ask Locate to correct it.'],
  SUBTOTAL: ['The total before VAT is more than its lines add up to', 'Ask Locate to correct it.'],
  SUBTOTAL_LESS: ['The total before VAT is less than its lines add up to', 'A discount may be missing from the lines.'],
  SALES_UP: ['Sales commission went up since the invoice before', 'Ask Locate why it changed.'],
  PAID_UP: ['Commission on paid orders went up since the invoice before', 'Ask Locate why it changed.'],
  SALES_BRANCH: ['Another branch pays a lower sales commission this month', 'Ask Locate for the same rate.'],
  PAID_BRANCH: ['Another branch pays a lower commission on paid orders this month', 'Ask Locate for the same rate.'],
  DELIVERY_UP: ['Delivery offers take a bigger share of sales than the invoice before', 'Check which offers were running.'],
  NEW_CHARGE: ['A kind of charge we have not seen before', 'Ask Locate what it is.'],
  OTHER_CHARGES: ['Other charges', 'Ask Locate what each one was for.'],
  VAT: ['VAT is not 15% of the total before VAT', 'Ask Locate to correct it.'],
  TOTAL: ['The total is not the amount before VAT plus VAT', 'Ask Locate to correct it.'],
  STATEMENT: ['The balance statement does not add up', 'Ask Locate what is still open.'],
  TRANSFERS: ['The transfers listed do not add up to the amount sent to us', 'Check the bank statement.'],
  TILLS: ['Locate counts more orders than our tills', 'Ask Locate for the list of orders. Delivery fees paid by customers can be one reason.'],
};
export const LOC_FOLLOW: Record<LocFollow, [string, Tone]> = { ASKED: ['Asked Locate', 'info'], SETTLED: ['Settled', 'ok'] };

const percent = (bp: number | null | undefined, digits: number) => (bp == null ? '—' : `${(bp / 100).toLocaleString('en-US', { maximumFractionDigits: digits })}%`);
export const locPct = (bp: number | null | undefined) => percent(bp, 1);
export const locRate = (bp: number | null | undefined) => percent(bp, 2);
export const shareOf = (h: number, net: number) => (net > 0 ? Math.round((h * 10000) / net) : null);
export const asks = (r: Pick<LocRow, 'checks'>) => r.checks.filter((c) => c.level === 'ASK');

// The badge of an invoice in the month's list.
export function locState(r: Pick<LocRow, 'checks' | 'over_h'>): { phrase: string; tone: Tone; more: string } {
  const n = asks(r).length;
  if (r.over_h) return { phrase: 'Overcharged', tone: 'bad', more: amt(r.over_h) };
  return n ? { phrase: 'To ask', tone: 'warn', more: String(n) } : { phrase: 'Fine', tone: 'ok', more: '' };
}
type Say = (phrase: string) => string;
// The figures behind a check, in one line.
export function locWhy(c: LocCheck, t: Say, lang: Lang): string {
  return [
    c.charged_bp !== undefined ? `${t('Charged')} ${locRate(c.charged_bp)}` : '',
    c.agreed_bp !== undefined ? `${t('it should be')} ${locRate(c.agreed_bp)}` : '',
    c.was_bp !== undefined ? `${t(c.was_period ? 'before it was' : 'the lowest is')} ${locRate(c.was_bp)}${c.was_period ? ` (${monthName(c.was_period, lang)})` : ''}` : '',
    c.right_h !== undefined ? `${t('Locate says')} ${amt(c.charged_h)}` : '',
    c.right_h !== undefined ? `${t(c.code === 'TILLS' ? 'our tills say' : 'it should be')} ${amt(c.right_h)}` : '',
    c.line && c.code === 'NEW_CHARGE' ? c.line : '', ...(c.names ?? []),
  ].filter(Boolean).join(' · ');
}
// The same kind of charge on the invoice before.
export function lineBefore(kind: LocKind, prev: LocInvoice['prev']): number | null {
  const f = prev?.figures;
  return !f || kind === 'UNKNOWN' ? null : { SALES: f.sales_h, PAID: f.paid_h, DELIVERY: f.delivery_h, OTHER: f.other_h }[kind];
}

export function monthCsv(o: Pick<LocMonth, 'rows'>, t: Say): string {
  return csvOf(['Branch', 'Invoice', 'Month', 'Orders, with VAT', 'Orders before VAT (SAR)', 'Sales commission', 'Sales commission %', 'Paid orders commission', 'Paid orders commission %', 'Delivery offers', 'Other charges', 'Total before VAT', 'Share of sales', 'Overcharged (SAR)', 'To ask Locate'].map(t),
    o.rows.map((r) => [r.branch_name, r.locate_no, r.period, sarNum(r.orders_h), sarNum(r.figures.net_h), sarNum(r.figures.sales_h), (r.figures.sales_bp ?? 0) / 100, sarNum(r.figures.paid_h), (r.figures.paid_bp ?? 0) / 100,
      sarNum(r.figures.delivery_h), sarNum(r.figures.other_h), sarNum(r.figures.fees_h), (r.figures.all_in_bp ?? 0) / 100, sarNum(r.over_h), asks(r).map((c) => t(LOC_CHECK[c.code]?.[0] ?? c.code)).join('; ')]));
}

// Months to choose from: this month and two years back, and any other that is needed (a month already chosen).
export function monthChoices(thisMonth: string, lang: Lang, also?: string | null): { value: string; label: string }[] {
  const out = [thisMonth];
  while (out.length < 25) out.push(prevMonth(out[out.length - 1]));
  if (also && !out.includes(also)) out.push(also);
  return out.sort().reverse().map((m) => ({ value: m, label: monthName(m, lang) }));
}

// ── Adding invoices: several PDFs, each read by the server first ──
export interface LocFile { key: number; name: string; data: string; read?: LocRead; branch_id: string; error?: string; saved?: boolean }
export const MAX_PDF = 3_000_000;
export const pdfProblem = (data: string) => ((data.length - data.indexOf(',') - 1) * 0.75 > MAX_PDF ? 'The file is too large (at most 3 MB)' : null);
export const fileReady = (x: LocFile) => !!x.read?.readable && !x.read.saved_id && !!x.branch_id && !x.saved && !x.error;
export const twice = (list: LocFile[], x: LocFile, no: string | null) => !!no && list.some((y) => y.key !== x.key && !y.error && y.read?.locate_no === no);
// After saving: nothing left to do for any file.
export const allSaved = (list: LocFile[]) => list.length > 0 && list.every((x) => x.saved || x.read?.saved_id);

// Website links → app screens.
export function locateRoute(href: string, role: string | undefined): NativeRoute | null {
  if (role !== 'ACCOUNTANT' && role !== 'CFO' && role !== 'ADMIN') return null;
  const [path, q = ''] = href.split('?');
  if (path === '#/locate') return { pathname: '/locate', params: Object.fromEntries(new URLSearchParams(q)) };
  if (path === '#/locate/add') return { pathname: '/locate/add' };
  const m = /^#\/locate\/(\d+)$/.exec(path);
  return m ? { pathname: '/locate/[id]', params: { id: m[1] } } : null;
}
