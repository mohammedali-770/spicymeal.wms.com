// The owner reports in the app (the website's #/dashboard, #/scorecard and #/delivery-drivers): this month against the
// same days last month, the branch scorecard, and the LazyWait delivery-driver figures. No value imports, so the tests
// run in node.
import type { NativeRoute } from './orders-core';
import type { Tile } from './office-core';

export function reportRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const params = Object.fromEntries(new URLSearchParams(q));
  const r = role ?? '';
  if (path === '#/dashboard') return r === 'ADMIN' || r === 'CFO' ? { pathname: '/reports', params } : null;
  if (path === '#/scorecard') return ['ADMIN', 'CFO', 'ACCOUNTANT'].includes(r) ? { pathname: '/reports/scorecard', params } : null;
  if (path === '#/delivery-drivers') return r === 'ADMIN' || r === 'CFO' ? { pathname: '/reports/drivers', params } : null;
  return null;
}

// ── the owner dashboard ──
type Money = { issued_h: number; purchases_h: number; written_off_h: number; branch_waste_h: number; maintenance_h: number; orders: number };
export interface Budget { area: string; label: string; budget_h: number | null; spent_h: number; on_order_h: number; used_pct: number | null; over: boolean }
export interface Dashboard { today: string; month: string; compared_to: string; now: Money; before: Money; stock_value_h: number; owed_h: number; overdue_h: number; missing_costs?: number;
  waiting: { purchase_orders: number; payments_owner: number; payments_cfo: number; branch_orders: number; maintenance_open: number };
  top_branches: { branch_id?: number; branch_name: string; total_value_h: number }[]; trend: { date: string; orders: number; value_h: number }[]; budgets: Budget[] }

// the change against last month, and whether it is good news ('up' is good for sales, 'down' for costs and losses)
export function delta(now: number, before: number, good: 'up' | 'down'): { pct: number; good: boolean } | null {
  if (!before) return null;
  const pct = Math.round(((now - before) / before) * 100);
  return { pct, good: pct === 0 ? true : (pct > 0) === (good === 'up') };
}
const money = (h: number) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// the money tiles, each opening the screen behind its figure (as on the website)
export function dashTiles(d: Dashboard, role: string): (Tile & { delta?: ReturnType<typeof delta> | 'none' })[] {
  const adm = role === 'ADMIN';
  const fig = (k: keyof Money, phrase: string, good: 'up' | 'down', href: string) => ({ key: k, value: money(d.now[k]), phrase, href, hot: false, delta: delta(d.now[k], d.before[k], good) ?? 'none' as const });
  return [
    fig('issued_h', 'Issued to branches (SAR)', 'up', adm ? '#/scorecard' : '#/summary'),
    fig('purchases_h', 'Bought from suppliers (SAR)', 'down', adm ? '#/po' : '#/invoices'),
    fig('written_off_h', 'Written off (SAR)', 'down', '#/losses'),
    fig('branch_waste_h', 'Branch waste (SAR)', 'down', '#/branch-stock'),
    fig('maintenance_h', 'Maintenance (SAR)', 'down', adm ? '' : '#/maint-costs'),
    { key: 'stock', value: money(d.stock_value_h), phrase: 'Stock on hand today (SAR)', href: '', hot: false },
    { key: 'owed', value: money(d.owed_h), phrase: 'Owed to suppliers (SAR)', href: adm ? '' : '#/payables', hot: d.overdue_h > 0 },
  ];
}
export function waitingRows(d: Dashboard): [number, string, string][] {
  const w = d.waiting;
  return [[w.purchase_orders, 'Purchase orders waiting for approval', '#/po'], [w.payments_owner, 'Payments waiting for the administrator', '#/requests?status=APPROVED'],
    [w.payments_cfo, 'Payment requests waiting for the CFO', '#/requests?status=SUBMITTED'], [w.branch_orders, 'Branch orders not yet accepted', ''], [w.maintenance_open, 'Maintenance jobs open', '']];
}
// heights of the day columns, 0 to 1 against the biggest day
export const barHeights = (vals: number[]) => { const m = Math.max(0, ...vals); return vals.map((v) => (m ? v / m : 0)); };

// ── the branch scorecard ──
export interface ScoreRow { branch_id: number; branch_code: string; branch_name: string; orders: number; value_h: number; deliveries: number; deliveries_with_diff: number; waste_qty: number; waste_h: number;
  counts: number; last_count: string | null; rejected: number; maintenance: number; waste_pct: number | null; active: boolean; use_pct?: number | null; use_gap_h?: number | null; lost: { waste: number; differences: number; no_count: number; stock_use?: number; complaints?: number; checklists?: number }; complaints?: number; complaints_fault?: number; rating?: number | null; rated?: number; score: number | null; checklists_due?: number; checklists_done?: number }
export interface RejectingDept { id: number; code: string; name: string; orders: number; rejected: number; rejected_by: { name: string; n: number }[] }
export interface Scorecard { from: string; to: string; days: number; waste_free_pct: number; use_free_pct?: number; use_points?: number; checklist_points?: number; branches: ScoreRow[]; departments?: RejectingDept[]; average: number | null; totals: { value_h: number; waste_h: number } }
export const scoreTone = (s: number | null): 'ok' | 'warn' | 'bad' | 'plain' => (s == null ? 'plain' : s >= 85 ? 'ok' : s >= 65 ? 'warn' : 'bad');
export function lostPoints(r: Pick<ScoreRow, 'lost'>): [string, number][] {
  const o: [string, number][] = [];
  if (r.lost.waste) o.push(['Waste', r.lost.waste]);
  if (r.lost.differences) o.push(['Delivery differences', r.lost.differences]);
  if (r.lost.no_count) o.push(['No stock count', r.lost.no_count]);
  if (r.lost.stock_use) o.push(['Stock use above expected', r.lost.stock_use]);
  if (r.lost.complaints) o.push(['Complaints at fault', r.lost.complaints]);
  if (r.lost.checklists) o.push(['Missed checklists', r.lost.checklists]);
  return o;
}

// ── delivery drivers (LazyWait) ──
export const DT_TABS: [string, string][] = [['day', 'Daily overview'], ['hourly', 'Hourly tracking'], ['drivers', 'Driver performance'], ['range', 'Branches and months'], ['pay', 'Driver pay'],
  ['quality', 'Data quality'], ['monitor', 'Collection'], ['import', 'Bring in a file']];
export const DT_CH: [string, string][] = [['DRV', 'Own drivers (named)'], ['LWA', 'LazyWait app'], ['LOC', 'Locate app'], ['UNK', 'Delivery, source unknown'], ['OTH', 'Other']];
// LazyWait times are kept in UTC; people read Riyadh time (UTC+3 all year)
export const riyadhClock = (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(11, 16) : '—');
export const DT_STATE: Record<string, string> = { live: 'On time', late: 'Late', recovered: 'Recovered', manual: 'Manual', missing: 'Missing' };
export const DT_FLAG: Record<string, string> = { staff_generic_delivery: 'Delivery without a driver name', app_check_missing: 'App order whose detail could not be read', unidentified_type: 'Order type is not a name',
  conflict: 'Conflicting signs (app and driver)', phone_like_type: 'Order type looks like a phone number (hidden)', deliverect_other_channel: 'Deliverect, not Locate', deliverect_no_channel: 'Deliverect without a channel' };
export const DT_SIMILAR: Record<string, string> = { same_letters: 'Only spaces or letter forms differ', one_letter: 'One letter differs', contained: 'One name is inside the other' };
export const DT_TRIGGER: Record<string, string> = { schedule: 'Scheduled', manual: 'Manual', recovery: 'Recovery', history: 'History rebuild' };
export const DT_OUTCOME: Record<string, string> = { success: 'Success', partial: 'Partial', failed: 'Failed', skipped: 'Skipped' };
export const DT_LEGACY: Record<string, string> = { paid: 'Paid', open: 'Open', void: 'Void', refund: 'Refund', pickups: 'Pickups', delivery_total: 'Delivery total' };
export const dtTab = (v: string | undefined) => (DT_TABS.some(([k]) => k === v) ? v! : 'day');
export const dtNum = (v: number | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('en-US'));
export const dtPct = (v: number | null | undefined) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
export const dtSigned = (v: number | null | undefined) => (v == null ? '—' : `${v > 0 ? '+' : ''}${v}`);
export type Names = Record<string, { name_en: string | null; name_ar: string | null; ignored?: boolean }>;
export const dtBranch = (names: Names | undefined, id: string, lang: string) => { const b = names?.[id]; return (lang === 'ar' && b?.name_ar) || b?.name_en || id; };
export const dtBranchChoices = (names: Names | undefined, lang: string) => Object.entries(names ?? {}).filter(([, b]) => !b.ignored)
  .sort((a, b) => String(a[1].name_en).localeCompare(String(b[1].name_en))).map(([id]) => ({ value: id, label: dtBranch(names, id, lang) }));
// a day n days before a date, as YYYY-MM-DD
export const daysBefore = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) - n * 864e5).toISOString().slice(0, 10);

export interface DtMetrics { assigned: number; paid: number; open: number; void: number; refund: number; delivery_total: number; pickups: number; coverage: number | null; channels: Record<string, number>; matrix: Record<string, Record<string, number>> }
export interface DtSlot { slot: string; state: string; status?: string; retrieved_at?: string; final?: boolean; total?: DtMetrics; new?: { since: string; assigned: number; paid: number; delivery_total: number } | null; dispatched?: number | null }
export interface DtDispatchRow { lw_branch: string; driver_id: string; driver_name: string | null; deliveries: number; delivered: number; canceled: number }
export interface DtDay { op_date: string; slots: DtSlot[]; complete: boolean; total: DtMetrics | null; names: Names; branches_failed?: string[];
  as_of?: { slot: string; kind: string; status: string }; branches: (DtMetrics & { lw_branch: string; dispatch: { deliveries: number; canceled: number } | null })[];
  drivers: { driver: string; lw_branch: string; assigned: number; P: number; O: number; V: number; R: number }[]; dispatch?: { as_of: { slot: string }; drivers: DtDispatchRow[] } | null }
export interface DtRangeDay { op_date: string; state: string; as_of?: string; branches_failed?: string[]; total?: DtMetrics; dispatch?: { deliveries: number } | null }
export interface DtRange { from: string; to: string; days: DtRangeDay[]; complete_days: number; incomplete_days: number; missing_days: number; total: DtMetrics; average_per_complete_day: { assigned: number } | null;
  branches: (DtMetrics & { lw_branch: string; days: number; complete_days: number })[]; names: Names;
  drivers: { driver: string; lw_branch: string; assigned: number; P: number; O: number; V: number; R: number; days_active: number; first_day: string | null; last_day: string | null; by_day: Record<string, { assigned: number }> }[];
  dispatch_drivers: (DtDispatchRow & { days_active: number; first_day: string | null; last_day: string | null })[] }
export interface DtQuality { from: string; to: string; flags: { op_date: string; lw_branch: string; flag: string; n: number }[]; similar_names: { a: string; b: string; reason: string }[];
  reconciliation: { op_date: string; lw_branch: string; ok: boolean; detail: { order_type: string; ours: Record<string, number>; lazywait: Record<string, number> }[] }[];
  legacy_vs_lazywait: { op_date: string; lw_branch: string; differences: { what: string; legacy: number; lazywait: number }[] }[]; fulfillment_statuses: { v: string | null; n: number }[] }
export interface DtMonitor { from: string; to: string; lazywait_connected: boolean; rebuild: { from: string; to: string; running: boolean; days: unknown[]; error?: string } | null;
  grid: { op_date: string; slots: { slot: string; kind: string; status?: string }[] }[];
  runs: { op_date: string; slot: string | null; trigger: string; outcome: string; error_code: string | null; started_at: string; orders: number | null; requests: number | null; branches_failed: string[] }[] }
// a file brought in: the spicymeal.lwdrivers.v1 format (or the old tracker's export) read as JSON
export function readDriversFile(text: string): unknown {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('This is not a delivery-driver file'); }
  if (!data || typeof data !== 'object') throw new Error('This is not a delivery-driver file');
  return data;
}

// ── driver pay: what our own drivers earn for each delivery, month by month (the Pay tab of Delivery Drivers) ──
export interface TillName { lw_branch: string; driver_name: string; n: number }
export interface PayLine {
  payee_id: number; name: string; staff_id: number | null; staff_no: string | null; staff_name: string | null; rate_h: number; deliveries: number; names: TillName[];
  adjust_h: number; adjust_reason: string | null; amount_h: number; pay?: { state: 'WAITING' | 'IN_PAYROLL' | 'PAID' | 'REMOVED'; month?: string };
}
export interface PayDriver { id: number; name: string; staff_id: number | null; staff_no: string | null; staff_name: string | null; rate_h: number }
export interface DriverPay {
  month: string; today: string; over: boolean; names: Names; lines: PayLine[]; open_names: TillName[]; left_out: TillName[]; empty_days: string[]; payees: PayDriver[]; stop: string | null;
  totals: { drivers: number; deliveries: number; amount_h: number; payroll_h: number; payment_h: number };
  sheet: { approved_at: string; approved_by_name: string | null; locked: string | null; open_names: TillName[]; due: { id: number; code: string; due_date: string; paid_h: number; cancelled: boolean } | null } | null;
  can: { edit: boolean; approve: boolean; reopen: boolean };
  usual_rate_h?: number | null; staff?: { id: number; staff_no: string; name: string }[]; payment?: { categories: { id: number; name_en: string; name_ar: string | null }[]; methods: string[] } | null;
}
export const PAY_STATE: Record<string, [string, 'plain' | 'warn' | 'ok' | 'bad']> = { WAITING: ['Waits for the next payroll', 'plain'], IN_PAYROLL: ['In the payroll', 'warn'], PAID: ['Paid', 'ok'], REMOVED: ['Taken off by HR', 'bad'] };
export const deliveriesOf = (rows: TillName[]) => rows.reduce((a, x) => a + x.n, 0);
/** An amount to add, or with a minus the amount to take off, as the server reads it. */
export const adjustAmount = (way: string, amount: string) => (way === '-' ? '-' : '') + amount.trim();
/** The people a driver can be linked to: active employees, and the one already linked even when they have left. */
export const driverStaff = (r: Pick<DriverPay, 'staff'>, p?: PayDriver) => [
  ...(p?.staff_id && !r.staff?.some((x) => x.id === p.staff_id) ? [{ id: p.staff_id, staff_no: p.staff_no ?? '', name: p.staff_name ?? '' }] : []), ...(r.staff ?? [])];
