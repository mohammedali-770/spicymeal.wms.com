// GR (Government Relations), the website's public/gov.js: the expiry board of every government paper (employee
// papers from HR, licences and vehicle papers from Maintenance), the GR to-do list and government fees. The GR officer
// keeps them; the administrator and HR read them; accounts post the fees to the books and the CFO reads them.
// Pure functions only, so they can be tested without a phone.
import type { NativeRoute } from './orders-core';
import type { Tile } from './office-core';

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';
export const GR_TASK_ST: Record<string, [string, Tone]> = { OPEN: ['Still open', 'info'], WAITING: ['Waiting for the government', 'warn'], DONE: ['Done', 'ok'], CANCELLED: ['Cancelled', 'plain'] };
export const GR_FEE_ST: Record<string, [string, Tone]> = { RECORDED: ['Waiting for accounts', 'info'], POSTED: ['In the books', 'ok'], CANCELLED: ['Cancelled', 'plain'] };
export const GR_SRC: Record<string, string> = { HR: 'Employee', MAINT: 'Licence / vehicle' };
export const GR_BOARD_TABS: [string, string][] = [['', 'All'], ['EXPIRED', 'Expired'], ['EXPIRING', 'Expiring soon'], ['VALID', 'Valid']];
export const GR_SOURCE_TABS: [string, string][] = [['', 'Everything'], ['HR', 'Employees'], ['MAINT', 'Licences & vehicles']];
export const GR_TASK_TABS: [string, string][] = [['', 'Still open'], ['DONE', 'Done'], ['CANCELLED', 'Cancelled'], ['ALL', 'All']];

// "in 5 days", "today", "3 days ago"
export function grLeft(n: number): [string, Record<string, number>] {
  return n < 0 ? ['{n} days ago', { n: -n }] : n === 0 ? ['today', {}] : ['in {n} days', { n }];
}

export interface GrHome {
  today: string; expired: number; expiring_30: number; open_tasks: number; overdue_tasks: number; abroad: number;
  fees_to_post: number; fees_to_post_h: number; fees_month_h: number;
}
export interface GrPaper {
  source: 'HR' | 'MAINT'; id: number; label: string; kind: string; title?: string | null; reference: string | null; expires_on: string; remind_days: number;
  who: string | null; staff_no?: string | null; staff_id?: number | null; place: string | null; branch_id?: number | null; task_id: number | null; task_number: string | null;
  issued_on?: string | null; notes?: string | null; location_type?: string; asset_id?: number | null; days_left: number; status: 'EXPIRED' | 'EXPIRING' | 'VALID';
}
export interface GrMeta {
  kinds: { code: string; label: string }[]; statuses: string[]; categories: { id: number; name_en: string; name_ar: string | null }[];
  branches: { id: number; branch_name: string }[]; staff?: { id: number; staff_no: string; name: string; place: string | null }[];
  doc_types?: string[]; assets?: { id: number; name: string; tag: string | null; kind: string }[]; pay_accounts?: { id: number; code: string; name_en: string; name_ar: string | null }[];
}
export interface GrTask {
  id: number; number: string; kind: string; kind_label: string; title: string; status: string; due_date: string; return_by: string | null; gov_ref: string | null; notes: string | null;
  staff_id: number | null; staff_no: string | null; staff_name: string | null; branch_id: number | null; branch_name: string | null; hr_document_id: number | null; maint_document_id: number | null;
  created_by_name: string | null; created_at: string; closed_by_name: string | null; closed_at: string | null; close_note: string | null;
  fees_h: number; overdue: boolean; days_left: number; late_return: boolean;
}
export interface GrFee {
  id: number; code: string; fee_date: string; category: string; category_ar: string | null; description: string; amount_h: number; status: string; receipt_no: string | null;
  branch_id: number | null; branch_name: string | null; task_id: number | null; task_number: string | null; account_name: string | null; account_name_ar: string | null; cancel_reason: string | null;
}
export interface GrTaskFull extends GrTask { fees: GrFee[]; history: { at: string; summary: string; by_name: string | null }[] }
export interface GrFees { rows: GrFee[]; totals: { category: string; category_ar: string | null; amount_h: number }[] }

const money = (h: number) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// The tiles at the top of the board (the website's GovHome).
export function grTiles(h: GrHome): Tile[] {
  return [
    { key: 'expired', value: String(h.expired), phrase: 'Expired', href: '#/gr?status=EXPIRED', hot: h.expired > 0 },
    { key: 'expiring', value: String(h.expiring_30), phrase: 'Expiring in 30 days', href: '#/gr?status=EXPIRING', hot: h.expiring_30 > 0 },
    { key: 'tasks', value: String(h.open_tasks), phrase: 'Open GR tasks', href: '#/gr/tasks', hot: false },
    { key: 'overdue', value: String(h.overdue_tasks), phrase: 'Overdue GR tasks', href: '#/gr/tasks', hot: h.overdue_tasks > 0 },
    { key: 'month', value: money(h.fees_month_h), phrase: 'Government fees this month (SAR)', href: '#/gr/fees', hot: false },
    { key: 'topost', value: String(h.fees_to_post), phrase: 'Fees waiting for accounts', href: '#/gr/fees?status=RECORDED', hot: false },
  ];
}
export const filterBoard = (rows: GrPaper[], status: string, source: string) => rows.filter((r) => (!status || r.status === status) && (!source || r.source === source));

// What each role may do (the server checks every request too).
export function grCan(role: string | undefined) {
  const gro = role === 'GR_OFFICER';
  return {
    gro,
    tasks: gro || role === 'ADMIN' || role === 'HR_MANAGER',
    board: gro || role === 'ADMIN' || role === 'HR_MANAGER',
    fees: gro || ['ADMIN', 'HR_MANAGER', 'ACCOUNTANT', 'CFO'].includes(role ?? ''),
    post: role === 'ACCOUNTANT',
  };
}
export const feeCancelable = (f: Pick<GrFee, 'status'>, role: string | undefined) => f.status === 'RECORDED' && (role === 'ACCOUNTANT' || role === 'GR_OFFICER');

// The due date a new task from a paper starts with: the expiry date, or today when it has passed.
export const taskDue = (p: Pick<GrPaper, 'expires_on'>, today: string) => (p.expires_on > today ? p.expires_on : today);
export const taskFromPaper = (p: Pick<GrPaper, 'source' | 'id'>, v: Record<string, string>) =>
  ({ ...v, [p.source === 'HR' ? 'hr_document_id' : 'maint_document_id']: p.id });

// Amount typed in SAR: "12.5" or "1,234.50".
export const amountOk = (s: string) => /^\d+(\.\d{1,2})?$/.test(s.trim().replace(/,/g, '')) && Number(s.trim().replace(/,/g, '')) > 0;

// Sheets to share, as rows (header first).
export function boardRows(list: GrPaper[], stateWord: (s: string) => string): (string | number)[][] {
  return [['Paper', 'Type', 'Whose', 'Number', 'Where', 'Number / reference', 'Expires', 'Days left', 'Status', 'GR task'],
    ...list.map((r) => [r.title || r.label, r.label, r.who || '', r.staff_no || '', r.place || '', r.reference || '', r.expires_on, r.days_left, stateWord(r.status), r.task_number || ''])];
}
export function taskRows(list: GrTask[]): (string | number)[][] {
  return [['Number', 'What', 'Title', 'Employee', 'Employee no.', 'Branch', 'Due', 'Back by', 'Status', 'Government no.', 'Fees SAR'],
    ...list.map((t) => [t.number, t.kind_label, t.title, t.staff_name || '', t.staff_no || '', t.branch_name || '', t.due_date, t.return_by || '', GR_TASK_ST[t.status]?.[0] || t.status, t.gov_ref || '', (t.fees_h / 100).toFixed(2)])];
}
export function feeRows(list: GrFee[]): (string | number)[][] {
  return [['Code', 'Paid on', 'Type', 'What for', 'Branch', 'Receipt no.', 'GR task', 'Amount SAR', 'Status'],
    ...list.map((f) => [f.code, f.fee_date, f.category, f.description, f.branch_name || '', f.receipt_no || '', f.task_number || '', (f.amount_h / 100).toFixed(2), GR_FEE_ST[f.status]?.[0] || f.status])];
}

// Website links → app screens. The GR officer's overview is the board.
export function grRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  const c = grCan(role);
  let m: RegExpExecArray | null;
  if (c.board && (path === '#/gr' || (c.gro && path === '#/home'))) return { pathname: '/gr', params: query };
  if (c.tasks && path === '#/gr/tasks') return { pathname: '/gr/tasks', params: query };
  if (c.tasks && (m = /^#\/gr\/tasks\/(\d+)$/.exec(path))) return { pathname: '/gr/task/[id]', params: { id: m[1] } };
  if (c.fees && path === '#/gr/fees') return { pathname: '/gr/fees', params: query };
  return null;
}
