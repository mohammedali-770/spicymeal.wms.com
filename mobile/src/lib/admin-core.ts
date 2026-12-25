// Administration (the website's public/admin.js): users, branches, items and settings, administrator only.
// Pure functions only, so they can be tested without a phone. No value imports (node runs the tests on this file).
import type { NativeRoute } from './orders-core';

// The roles an administrator may give a new user, in the website's order.
export const ADMIN_ROLES: [string, string][] = [['BRANCH', 'Branch'], ['WAREHOUSE_MANAGER', 'Warehouse / Factory Manager'], ['ACCOUNTANT', 'Accountant'], ['CFO', 'CFO'],
  ['MAINT_SUPERVISOR', 'Maintenance Supervisor'], ['TECHNICIAN', 'Technician'], ['HR_MANAGER', 'HR Manager'], ['CASH_COLLECTOR', 'Cash Collector'], ['MARKETING', 'Marketing'],
  ['GR_OFFICER', 'GR Officer (government relations)'], ['CALL_CENTER', 'Call Centre'], ['ADMIN', 'Administrator']];
// Every role a user can have, as the website's user list shows it
export const ROLE_WORD: Record<string, string> = {
  BRANCH: 'Branch', WAREHOUSE_MANAGER: 'Manager', ACCOUNTANT: 'Accountant', DRIVER: 'Driver', CFO: 'CFO', MAINT_SUPERVISOR: 'Maintenance Supervisor', TECHNICIAN: 'Technician',
  CASH_COLLECTOR: 'Cash Collector', MARKETING: 'Marketing', GR_OFFICER: 'GR Officer', CALL_CENTER: 'Call Centre', ADMIN: 'Administrator', HR_MANAGER: 'HR Manager', EMPLOYEE: 'Employee', SCREEN: 'Menu screen',
};
export const CUTOFF_CHOICES: [string, string][] = [['1', 'The day before delivery'], ['0', 'On the delivery day'], ['2', 'Two days before delivery']];
export const WEEK_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const REMINDERS: [Reminder, string][] = [['d7', '7 days before'], ['d3', '3 days before'], ['d1', '1 day before'], ['d0', 'On the due date'], ['overdue', 'When overdue']];
export type Reminder = 'd7' | 'd3' | 'd1' | 'd0' | 'overdue';

// GET /api/admin/users
export interface AdminUser {
  id: number; name: string; username: string; role: string; active: number; must_change_password: number; branch_id: number | null; branch_name: string | null;
  warehouse_id: number | null; source_name: string | null; source_code: string | null; driver_id: number | null; has_authenticator: number;
  demo?: number; // an app store reviewer's login: sees and reaches only other demo accounts
}
// GET /api/admin/branches
export interface AdminBranch { id: number; branch_code: string; branch_name: string; active: number; default_driver_name: string | null; usernames: string | null; orders: number }
// GET /api/admin/items
export interface AdminItem {
  id: number; item_code: string; item_name: string; item_name_ar: string | null; category: string; unit: string; active: number; orderable: number; barcode: string | null;
  warehouse_id: number; source_name: string; source_code: string;
}
// What POST /api/admin/users, /api/admin/branches and /reset-password return: shown once.
export interface TempLogin { username: string; temp_password: string; branch_code?: string }
// GET /api/admin/settings, /api/admin/purchasing, /api/admin/payments, /api/recurring/options (the part used here), /api/admin/lazywait
export interface Cutoff { cutoff_time: string | null; cutoff_days: number }
export interface Purchasing { approval_limit_h: number; lead_days: number; cover_days: number }
export interface PaySettings { owner_approval_above_h: number | null }
export interface RcSettings { horizon_days: number; week_start: number; reminders: Record<Reminder, boolean> }
export interface LwStatus { connected: boolean; via: 'key' | 'signin' | null; connected_at: string | null; connected_by: string | null; last_error: string | null }

export function adminRoute(href: string, role: string | undefined): NativeRoute | null {
  if (role !== 'ADMIN') return null;
  const [path, q = ''] = href.split('?');
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  if (path === '#/users') return { pathname: '/admin/users', params: {} };
  if (path === '#/branches') return { pathname: '/admin/branches', params: {} };
  if (path === '#/items') return { pathname: '/admin/items', params: params.source ? { source: params.source } : {} };
  if (path === '#/settings') return { pathname: '/admin/settings', params: {} };
  return null;
}

// A user's status, as words to translate and a badge tone
export const userStatus = (u: Pick<AdminUser, 'active' | 'must_change_password'>): [string, 'plain' | 'warn' | 'ok'] =>
  (!u.active ? ['Switched off', 'plain'] : u.must_change_password ? ['Has not chosen a password', 'warn'] : ['Active', 'ok']);
// View as: not for an administrator (sees everything already), a menu screen (has no pages) or someone switched off.
export const canViewAs = (u: Pick<AdminUser, 'active' | 'role'>) => !!u.active && !['ADMIN', 'SCREEN'].includes(u.role);
// Search a list by any of the given words (name, username, code…)
export const matches = (q: string, ...words: (string | null | undefined)[]) => !q.trim() || words.filter(Boolean).join(' ').toLowerCase().includes(q.trim().toLowerCase());

// The new-user form as the server takes it: the branch only for a branch user and the warehouse only for a manager
// (the server checks the same and says so; sending only what fits keeps its message from being about a hidden field).
export function userBody(v: Record<string, string>) {
  return { name: (v.name ?? '').trim(), username: (v.username ?? '').trim().toLowerCase(), role: v.role || 'BRANCH',
    branch_id: v.role === 'BRANCH' ? v.branch_id ?? '' : '', warehouse_id: v.role === 'WAREHOUSE_MANAGER' ? v.warehouse_id ?? '' : '' };
}

// The categories used by one source's items, in the order they first appear
export const categoriesFor = (rows: Pick<AdminItem, 'category'>[]) => [...new Set(rows.map((i) => i.category))];
// The item form as the server takes it: a typed new category wins over the list.
export function itemBody(v: Record<string, string>, isNew: boolean) {
  const o: Record<string, string> = { item_name: (v.item_name ?? '').trim(), item_name_ar: (v.item_name_ar ?? '').trim(), category: (v.new_category ?? '').trim() || v.category || '',
    unit: (v.unit ?? '').trim(), barcode: (v.barcode ?? '').trim(), orderable: v.orderable ?? '1' };
  if (isNew) o.item_code = (v.item_code ?? '').trim().toUpperCase();
  else o.active = v.active ?? '1';
  return o;
}

// Halalas as the SAR text a form starts with ("" when not set)
export const sarField = (h: number | null | undefined) => (h == null ? '' : (h / 100).toFixed(2));

// The settings screen keeps what is typed in each box as text, one box saved at a time.
export interface SettingsForm {
  cutoff_time: string; cutoff_days: string;
  approval_limit: string; lead_days: string; cover_days: string;
  owner_approval_above: string;
  horizon_days: string; week_start: number; reminders: Record<Reminder, boolean>;
}
export function settingsForm(c: Cutoff, p: Purchasing, pay: PaySettings, rc: RcSettings): SettingsForm {
  return { cutoff_time: c.cutoff_time ?? '', cutoff_days: String(c.cutoff_days), approval_limit: sarField(p.approval_limit_h), lead_days: String(p.lead_days), cover_days: String(p.cover_days),
    owner_approval_above: sarField(pay.owner_approval_above_h), horizon_days: String(rc.horizon_days), week_start: rc.week_start,
    reminders: { d7: !!rc.reminders?.d7, d3: !!rc.reminders?.d3, d1: !!rc.reminders?.d1, d0: !!rc.reminders?.d0, overdue: !!rc.reminders?.overdue } };
}
export type SettingsBox = 'cutoff' | 'purchasing' | 'payments' | 'recurring';
// Which boxes have changes not saved yet
export function changedBoxes(a: SettingsForm, b: SettingsForm): SettingsBox[] {
  const same = (keys: (keyof SettingsForm)[]) => keys.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));
  return ([['cutoff', ['cutoff_time', 'cutoff_days']], ['purchasing', ['approval_limit', 'lead_days', 'cover_days']], ['payments', ['owner_approval_above']],
    ['recurring', ['horizon_days', 'week_start', 'reminders']]] as [SettingsBox, (keyof SettingsForm)[]][]).filter(([, k]) => !same(k)).map(([b]) => b);
}
// The request that saves one box: method, path and body, as the website sends them.
export function settingsSave(box: SettingsBox, f: SettingsForm): { path: string; body: Record<string, unknown> } {
  if (box === 'cutoff') return { path: '/api/admin/settings', body: { cutoff_time: f.cutoff_time, cutoff_days: f.cutoff_days } };
  if (box === 'purchasing') return { path: '/api/admin/purchasing', body: { approval_limit: f.approval_limit.trim(), lead_days: f.lead_days.trim(), cover_days: f.cover_days.trim() } };
  if (box === 'payments') return { path: '/api/admin/payments', body: { owner_approval_above: f.owner_approval_above.trim() } };
  return { path: '/api/recurring/settings', body: { horizon_days: Number(f.horizon_days), week_start: f.week_start, reminders: { ...f.reminders } } };
}
