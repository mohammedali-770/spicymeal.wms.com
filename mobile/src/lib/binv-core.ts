// Branch supplier invoices by photo, native (the website's BranchSupplierInvoices and BranchInvoicesOffice in
// public/branchinvoices.js): shapes, words and the small rules the two screens share. Pure functions only.
import type { Tone } from './orders-core.ts';

export type NativeRoute = { pathname: string; params?: Record<string, string> };
export const BI_OFFICE = ['ACCOUNTANT', 'CFO', 'HR_MANAGER', 'ADMIN', 'GENERAL_MANAGER'];
export const BI_FIN = ['ACCOUNTANT', 'CFO'];
export const BI_WORK = ['ACCOUNTANT', 'CFO', 'HR_MANAGER'];
export type BiTab = 'invoices' | 'problems' | 'statements' | 'board' | 'suppliers';
export const BI_TABS: [BiTab, string][] = [['invoices', 'Invoices'], ['problems', 'Problems'], ['statements', 'Statements'], ['board', 'Month board'], ['suppliers', 'Suppliers & rules']];

// GET /api/branch-invoices/today (branchinvoices.js branchToday)
export interface BiDayRow { supplier_id: number; supplier_name: string; expected: number; uploaded: number; none: boolean; state: 'OK' | 'NONE' | 'MISSING' | 'FEWER' | 'MORE' }
export interface BiInvoice {
  id: number; branch_id: number; supplier_id: number; invoice_date: string; invoice_no: string | null; total_h: number; note: string | null;
  created_at: string; checked_at: string | null; cancelled_at: string | null; cancel_reason: string | null;
  supplier_name: string; branch_name: string; created_by_name: string; statement_result: string | null;
}
export interface BiToday { day: string; today: string; rows: BiDayRow[]; gate: { day: string; missing: string[] }; suppliers: { id: number; supplier_name: string }[]; back_days: number; invoices: BiInvoice[] }
export interface BiRule { id: number; supplier_id: number; branch_id: number | null; per_day: number; days: string; supplier_name: string; branch_name: string | null }
export interface BiAlert {
  id: number; day: string; branch_id: number; supplier_id: number; expected: number; uploaded: number; kind: 'FEWER' | 'MORE';
  resolved_at: string | null; resolve_note: string | null; resolved_by_name: string | null; branch_name: string; supplier_name: string; uploaded_now: number; none_now: number | null;
}
export interface BiStatementRow { id: number; supplier_id: number; supplier_name: string; from_date: string; to_date: string; file_name: string | null; includes_vat: number; line_count: number; problem_count: number; created_at: string; created_by_name: string; open_count: number }
export interface BiLine {
  id: number; row_no: number; line_date: string | null; branch_text: string | null; branch_id: number | null; branch_name: string | null; invoice_no: string | null; amount_h: number;
  invoice_id: number | null; result: 'MATCH' | 'AMOUNT_DIFFERS' | 'NO_PHOTO' | 'DUPLICATE'; diff_h: number | null; resolved_at: string | null; resolve_note: string | null; resolved_by_name: string | null;
  invoice_date: string | null; ours_h: number | null; our_invoice_no: string | null; our_branch_name: string | null;
}
export interface BiStatement extends BiStatementRow {
  lines: BiLine[]; not_on_statement: { id: number; branch_id: number; branch_name: string; invoice_date: string; invoice_no: string | null; total_h: number }[];
  totals: { statement_h: number; matched_h: number; not_on_h: number }; counts: { match: number; differs: number; no_photo: number; duplicate: number; credit: number; not_on: number; open: number };
}
export interface BiBoardRow { branch_id: number; branch_name: string; expected: number; uploaded: number; missing_days: number; fewer: number; more: number; none: number }
export interface BiLists { branches: { id: number; branch_name: string }[]; suppliers: { id: number; supplier_name: string }[] }

// The website's words for a day's state per supplier and a statement line's result (same keys as public/branchinvoices.js).
export const BI_STATE: Record<BiDayRow['state'], [string, Tone]> = {
  OK: ['Uploaded', 'ok'], NONE: ['No delivery', 'plain'], MISSING: ['Missing', 'bad'], FEWER: ['Fewer than expected', 'warn'], MORE: ['More than expected', 'info'],
};
export const BI_RESULT: Record<string, [string, Tone]> = {
  MATCH: ['Agrees', 'ok'], AMOUNT_DIFFERS: ['Amount differs', 'warn'], NO_PHOTO: ['No photo', 'bad'], DUPLICATE: ['Listed twice', 'info'], CREDIT: ['Credit note', 'plain'],
};
export const BI_ALERT_KIND: Record<string, string> = { FEWER: 'Fewer photos than expected', MORE: 'More photos than expected' };
// The statement's columns the import recognises (BI_ST_FIELDS on the website).
export const BI_ST_FIELDS: Record<string, string[]> = {
  date: ['date', 'invoice date', 'transaction date', 'doc date', 'التاريخ', 'تاريخ', 'تاريخ الفاتورة'],
  branch: ['branch', 'customer', 'store', 'outlet', 'location', 'ship to', 'delivered to', 'الفرع', 'العميل', 'الموقع', 'جهة التوريد'],
  invoice_no: ['invoice no', 'invoice number', 'invoice', 'inv no', 'document', 'doc no', 'reference', 'رقم الفاتورة', 'الفاتورة', 'المرجع', 'رقم المستند'],
  amount: ['amount', 'total', 'net amount', 'invoice amount', 'debit', 'grand total', 'المبلغ', 'الإجمالي', 'إجمالي', 'مدين', 'قيمة الفاتورة'],
};
export const BI_ST_LABEL: Record<string, string> = { date: 'Date', branch: 'Branch', invoice_no: 'Invoice number', amount: 'Amount' };
export const WEEKDAYS: [string, string][] = [['0', 'Sun'], ['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat']];

export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
/** The days a branch may still add a photo for: today and back_days back, newest first. */
export const biDayList = (today: string, back: number) => Array.from({ length: back + 1 }, (_, i) => addDays(today, -i));
/** A date in a statement cell: ISO, or day/month/year with any separator; anything else is kept as typed. */
export function biDate(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})/.exec(s);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return s;
}
export interface BiImportLine { date: string; branch: string; invoice_no: string; amount: string }
/** The rows under the heading row turned into statement lines; rows without an amount are left out. */
export function biLines(rows: string[][], header: number, map: Record<string, number | ''>): { lines: BiImportLine[]; problem?: string } {
  if (map.amount === '' || map.amount == null) return { lines: [], problem: 'Choose the amount column' };
  const cell = (r: string[], k: string) => (map[k] === '' || map[k] == null ? '' : String(r[map[k] as number] ?? '').trim());
  const lines: BiImportLine[] = [];
  for (const r of rows.slice(header + 1)) {
    const amount = cell(r, 'amount').replace(/−/g, '-').replace(/[^\d.\-()]/g, '');
    if (!amount || !/\d/.test(amount)) continue;
    lines.push({ date: biDate(cell(r, 'date')), branch: cell(r, 'branch'), invoice_no: cell(r, 'invoice_no'), amount });
  }
  return lines.length ? { lines } : { lines, problem: 'No row has an amount' };
}
/** Pasted text: tabs, or two or more spaces, or semicolons between the columns. */
export const biPasteRows = (text: string): string[][] => text.trim().split(/\r?\n/).map((l) => (l.includes('\t') ? l : l.replace(/ {2,}|;/g, '\t')).split('\t').map((c) => c.trim()));
/** A total as the branch types it: "1,234.50" → halalas, or null when it is not a number. */
export const biMoney = (s: string): number | null => { const n = Number(String(s).replace(/[^\d.]/g, '')); return s.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null; };
/** Whether a branch may still cancel this photo: within the days back, not yet on a statement. */
export const biCanCancel = (i: BiInvoice, today: string, back: number) => !i.cancelled_at && i.invoice_date >= addDays(today, -back) && !i.statement_result;

// The website's links that open natively.
export function binvRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  if (role === 'BRANCH' && path === '#/supplier-invoices') return { pathname: '/orders/invoices', params: query };
  if (role && BI_OFFICE.includes(role) && path === '#/branch-invoices') return { pathname: '/buy/branch-invoices', params: query };
  return null;
}
