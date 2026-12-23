// Cost centers (and their import from Excel), expense categories and budgets, native (the website's
// public/recurring.js and the Budgets page in public/finance.js). Pure functions only, so they can be tested.
import type { Tone } from './me-core';

export const CC_IMPORT_FIELDS: Record<string, string[]> = {
  code: ['cc code', 'code', 'cost center code', 'cost centre code', 'cost center', 'cc', 'cc no', 'cc number', 'الرمز', 'رمز مركز التكلفة', 'كود', 'رقم مركز التكلفة'],
  name: ['cc name', 'name', 'cost center name', 'cost centre name', 'title', 'الاسم', 'اسم مركز التكلفة', 'مركز التكلفة'],
  department: ['department', 'dept', 'division', 'القسم', 'الإدارة'], branch: ['branch', 'location', 'site', 'الفرع', 'الموقع'],
  description: ['description', 'notes', 'remarks', 'details', 'الوصف', 'ملاحظات'], status: ['status', 'active', 'state', 'الحالة'],
};
export const CC_FIELD_LABEL: Record<string, string> = { code: 'CC Code', name: 'CC Name', department: 'Department', branch: 'Branch', description: 'Description', status: 'Status' };
export const CC_OUTCOME: Record<string, [string, Tone]> = { CREATED: ['New', 'ok'], UPDATED: ['Will be updated', 'gold'], UNCHANGED: ['No change', 'plain'], SKIPPED: ['Skipped', 'plain'], REJECTED: ['Has a problem', 'bad'] };
// The same outcomes, once the import is done
export const CC_DONE: Record<string, string> = { CREATED: 'New', UPDATED: 'Updated', UNCHANGED: 'No change', SKIPPED: 'Skipped', REJECTED: 'Rejected' };

export interface CostCenterRow { id: number; code: string; name: string; department: string | null; branch: string | null; description: string | null; active: number; used: number }
export interface CostCenters { cost_centers: CostCenterRow[]; can_edit: boolean; summary: { setup_pending: boolean; active: number; total: number; last_import: { file_name: string; imported_at: string; by_name: string } | null } }
export interface ImportRow { row_number: number; code?: string; name?: string; department?: string; branch?: string; description?: string; status?: string; skip: boolean }
export interface ImportCheck {
  saved?: boolean; import_id?: number; not_in_file?: number;
  summary: { created: number; updated: number; unchanged: number; skipped: number; rejected: number };
  rows: { row_number: number; code: string; name: string; department: string | null; branch: string | null; outcome: string; errors: string[]; changes: { field: string; from: unknown; to: unknown }[]; skip: boolean }[];
}
export interface ImportRec { id: number; file_name: string; sheet_name: string | null; total_rows: number; created_count: number; updated_count: number; unchanged_count: number; skipped_count: number; rejected_count: number; imported_at: string; by_name: string }
export interface BudgetArea { area: string; label: string; budget_h: number | null; carried_from: string | null; spent_h: number; on_order_h: number; unpriced: number; remaining_h: number | null; used_pct: number | null; over: boolean }
export interface Budgets { month: string; current: boolean; areas: BudgetArea[]; can_edit: boolean; totals: { budget_h: number; spent_h: number; on_order_h: number } }

// The rows to send: what is under the heading row, empty rows left out, each mapped column taken. A problem is
// returned as the words to show (the same checks the website makes before sending).
export function importRows(rows: string[][], header: number, map: Record<string, number | ''>): { rows?: ImportRow[]; problem?: string } {
  if (map.code === '' || map.code == null || map.name === '' || map.name == null) return { problem: 'Choose the columns for the code and the name' };
  const cols = Object.values(map).filter((v) => v !== '' && v != null).map(String);
  if (new Set(cols).size !== cols.length) return { problem: 'Each column can be used only once' };
  const out: ImportRow[] = [];
  rows.forEach((row, i) => {
    if (i <= header || row.every((c) => !c)) return;
    const o: ImportRow = { row_number: i + 1, skip: false };
    for (const k of Object.keys(CC_FIELD_LABEL)) if (map[k] !== '' && map[k] != null) (o as unknown as Record<string, string>)[k] = row[Number(map[k])] ?? '';
    out.push(o);
  });
  if (!out.length) return { problem: 'The file has no rows to import' };
  if (out.length > 3000) return { problem: 'The file has too many rows (at most 3000)' };
  return { rows: out };
}
// How full a budget is: the bar's width (at most 100) and its colour.
export function budgetBar(a: Pick<BudgetArea, 'used_pct' | 'over'>): { width: number; tone: Tone } | null {
  if (a.used_pct == null) return null;
  return { width: Math.min(a.used_pct, 100), tone: a.over ? 'bad' : a.used_pct >= 85 ? 'gold' : 'ok' };
}

// ── links from the website's addresses to the native screens ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function setupRoute(href: string, role: string | undefined): NativeRoute | null {
  const r = role ?? '';
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpMatchArray | null;
  if (path === '#/budgets') return ['ACCOUNTANT', 'CFO'].includes(r) ? { pathname: '/pay/budgets', params: query } : null;
  if (!['ACCOUNTANT', 'CFO', 'ADMIN'].includes(r)) return null;
  if (path === '#/cost-centers/import') return r === 'ADMIN' ? { pathname: '/pay/cc-import' } : { pathname: '/pay/cost-centers' };
  if ((m = path.match(/^#\/cost-centers\/imports\/(\d+)$/))) return { pathname: '/pay/cc-imports', params: { id: m[1] } };
  if (path === '#/cost-centers/imports') return { pathname: '/pay/cc-imports' };
  if (path === '#/cost-centers') return { pathname: '/pay/cost-centers', params: query };
  if (path === '#/expense-categories') return { pathname: '/pay/categories' };
  return null;
}
