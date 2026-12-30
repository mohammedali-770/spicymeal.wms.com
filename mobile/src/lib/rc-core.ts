// Recurring payments, due payments and change requests, native (the website's public/recurring.js).
// Pure functions only, so they can be tested without a phone.
import type { Tone } from './me-core';

// ── words ──
export const RC_FREQ: Record<string, string> = { WEEKLY: 'Weekly', BIWEEKLY: 'Every 2 weeks', MONTHLY: 'Monthly', QUARTERLY: 'Every 3 months', SEMIANNUAL: 'Every 6 months', ANNUAL: 'Yearly', CUSTOM: 'Custom' };
export const RC_METHOD: Record<string, string> = { BANK_TRANSFER: 'Bank transfer', SADAD: 'SADAD', DIRECT_DEBIT: 'Direct debit', CHEQUE: 'Cheque', CARD: 'Card', CASH: 'Cash', OTHER: 'Other' };
export const RC_UNIT: Record<string, string> = { day: 'day(s)', week: 'week(s)', month: 'month(s)' };
export const UNIT_PICK: [string, string][] = [['day', 'Days'], ['week', 'Weeks'], ['month', 'Months']];
export const OCC_STATUS: Record<string, [string, Tone]> = {
  UPCOMING: ['Upcoming', 'plain'], DUE: ['Due', 'info'], PARTIALLY_PAID: ['Partly paid', 'gold'], INVOICE_RECEIVED: ['Invoice received', 'gold'], PAID: ['Paid', 'ok'], OVERDUE: ['Overdue', 'bad'], CANCELLED: ['Cancelled', 'plain'],
};
export const CR_TYPE: Record<string, string> = {
  ADJUSTMENT: 'Adjust the amount', PAYMENT_REVERSAL: 'Reverse a payment', CANCEL: 'Cancel a due payment', RECURRING_EDIT: 'Change the payment details',
  RECURRING_OFF: 'Switch off a recurring payment', RECURRING_ON: 'Switch a recurring payment on again', RECURRING_SPLIT: 'Change the cost-center split', RECURRING_NEW: 'Add a new recurring payment',
};
export const CR_STATUS: Record<string, [string, Tone]> = { PENDING: ['Waiting for CFO', 'gold'], APPROVED: ['Approved', 'ok'], REJECTED: ['Rejected', 'bad'], WITHDRAWN: ['Withdrawn', 'plain'] };
export const CR_TABS: [string, string][] = [['PENDING', 'Waiting for CFO'], ['APPROVED', 'Approved'], ['REJECTED', 'Rejected'], ['WITHDRAWN', 'Withdrawn'], ['ALL', 'All']];
export const RC_TABS: [string, string][] = [['active', 'Active'], ['inactive', 'Switched off'], ['approval', 'New, not approved yet'], ['all', 'All']];
export const DUE_TABS: [string, string][] = [['OPEN', 'Still to pay'], ['OVERDUE', 'Overdue'], ['PAID', 'Paid'], ['CANCELLED', 'Cancelled'], ['ALL', 'All']];
export const RC_FIELD: Record<string, string> = {
  name: 'Payment name', category_id: 'Category', subcategory_id: 'Subcategory', supplier_id: 'Paid to (supplier)', beneficiary: 'Paid to (name)', supplier_reference: 'Account / contract number',
  vat_included: 'Includes VAT', spread: 'Spread over its months', prepaid_h: 'Already paid, not used yet (SAR)', prepaid_from: 'As at (the day before the books start)', prepaid_until: 'Paid up to',
  description: 'Description', payment_type: 'Type', frequency: 'How often', interval_count: 'Every', interval_unit: 'Unit', expected_amount_h: 'Amount (SAR)', start_date: 'First due date', end_date: 'Last date',
  cost_center_id: 'Cost center', payment_method: 'Payment method', notes: 'Notes',
};
export const FILE_KIND: Record<string, string> = { CONTRACT: 'Contract', INVOICE: 'Invoice', PAYMENT_PROOF: 'Payment proof', OTHER: 'Other document' };
export const ALLOC_SOURCE: Record<string, string> = {
  OWN: 'Set for this period', KEPT: 'Kept as it was when the first payment was recorded — later changes to the recurring payment do not move it',
  TEMPLATE: 'Follows the standing split of the recurring payment', SINGLE: 'The cost center of the recurring payment', NONE: 'Not allocated to a cost center yet',
};
export const rcType = (t: string) => (t === 'FIXED' ? 'Fixed' : 'Variable');

// ── types (what the API sends) ──
export interface Cat { id: number; parent_id: number | null; name_en: string; name_ar: string | null; active: number; used?: number; subs: Omit<Cat, 'subs'>[] }
export interface CostCenter { id: number; code: string; name: string; department?: string | null; branch?: string | null; active?: number }
export interface RcOptions { suppliers: { id: number; supplier_name: string }[]; categories: Cat[]; cost_centers: CostCenter[]; methods: string[]; horizon_days: number }
export interface RcRow {
  id: number; code: string; name: string; payee: string; active: number; approval: string | null; payment_type: string; frequency: string; interval_count: number | null; interval_unit: string | null;
  expected_amount_h: number; monthly_h: number; category_en: string | null; category_ar: string | null; subcategory_en: string | null; subcategory_ar: string | null; cc_code: string | null; cc_name: string | null;
  next_due: string | null; last_paid: string | null; overdue: number; start_date: string; end_date: string | null;
}
export interface RcList { today: string; rows: RcRow[]; can_edit: boolean; summary: { active: number; waiting: number; not_approved: number; monthly_h: number; annual_h: number; variable: number; cost_centers: number } }
export interface Occ {
  id: number; code: string; recurring_payment_id: number; period_key: string; due_date: string; name: string; payee: string; category_en: string | null; category_ar: string | null; cc_code: string | null;
  status: string; cancelled: number; estimated: boolean; payable_h: number; paid_h: number; outstanding_h: number; overdue: boolean; days_overdue: number; expected_amount_h: number; actual_amount_h: number | null;
  payment_type: string; payment_method: string; has_invoice: boolean; adjust_h: number; notes: string | null; last_paid: string | null;
}
export interface Cr {
  id: number; type: string; status: string; reason: string; requested_by: number; requested_by_name: string; requested_at: string; decided_by_name: string | null; decision_note: string | null;
  occurrence_id: number | null; occ_code: string | null; due_date: string | null; rp_id: number; rp_code: string; payment_name: string; amount_h: number | null; payment_amount_h: number | null; payment_date: string | null;
  changes?: { k: string; before: unknown; after: unknown }[]; split?: { before: SplitShow[]; after: SplitShow[] }; proposal?: { payment_type: string; frequency: string; interval_count: number | null; interval_unit: string | null; expected_amount_h: number; start_date: string };
}
export interface SplitShow { code: string; percent_bp: number }
export interface FinFile { id: number; kind: string; original_name: string; size: number; by_name: string; uploaded_at: string; removed: number; remove_reason: string | null }
export interface AllocRow { cost_center_id: number; percent_bp: number | null; amount_h: number | null; code: string; name: string; cc_active?: number; paid_h?: number; share_bp?: number | null }
export interface Rc extends RcRow {
  category_id: number; subcategory_id: number | null; supplier_id: number | null; beneficiary: string | null; supplier_reference: string | null; description: string | null; notes: string | null; cost_center_id: number | null;
  payment_method: string; deactivate_reason: string | null; cc_active: number | null; occurrences: Occ[]; schedule_locked: boolean; upcoming_dates: string[]; can_edit: boolean; can_decide: boolean; can_submit: boolean;
  needs_approval: boolean; me: number; requests: Cr[]; files: FinFile[]; today: string; allocation_template: AllocRow[];
}
export interface OccDetail extends Occ {
  invoice_no: string | null; invoice_date: string | null; invoice_notes: string | null; invoice_by_name: string | null; invoice_at: string | null; invoice_dup_reason: string | null; cancel_reason: string | null;
  invoice_vat_h: number | null; invoice_vat_no: string | null; seller_vat_no: string | null; vat_inside_h: number; vat_claimed_h: number;
  payments: { id: number; paid_date: string; amount_h: number; method: string; reference: string | null; note: string | null; by_name: string; recorded_at: string; reversed_at: string | null; reversed_by_name: string | null; reverse_reason: string | null; dup_reason: string | null; bank_code?: string | null; bank_line_id?: number | null; confirm_state?: string | null }[];
  adjustments: { amount_h: number; reason: string; requested_by_name: string; approved_by_name: string; approved_at: string }[];
  requests: Cr[]; files: FinFile[]; can_edit: boolean; can_reverse: boolean; can_decide: boolean; can_request: boolean; can_confirm: boolean; waiting_h: number; today: string;
  allocation: { source: string; mode: string; rows: AllocRow[]; unallocated_h: number; problem: boolean; previous: { mode: string; rows: AllocRow[] } | null };
}

// ── rules ──
export const catText = (en: string | null | undefined, ar: string | null | undefined, lang: string) => (lang === 'ar' && ar ? ar : en) || '';
export const pct = (bp: number) => `${(bp / 100).toFixed(2).replace(/\.?0+$/, '')}%`;
// A new payment is not live until the CFO approves it.
export function rcState(d: { approval: string | null; active: number }): [string, Tone] {
  return d.approval === 'PENDING' ? ['Waiting for CFO approval', 'gold'] : d.approval ? ['Not approved', 'bad'] : d.active ? ['Active', 'ok'] : ['Switched off', 'plain'];
}
// Settled with nothing paid (a credit note brought the bill to 0) reads "Nothing to pay", not "Paid".
export function occState(o: Pick<Occ, 'status' | 'paid_h'>): [string, Tone] {
  if (o.status === 'PAID' && !o.paid_h) return ['Nothing to pay', 'ok'];
  return OCC_STATUS[o.status] ?? [o.status, 'plain'];
}
export function freqText(d: { frequency: string; interval_count: number | null; interval_unit: string | null }, t: (p: string, v?: Record<string, string | number>) => string) {
  return d.frequency === 'CUSTOM' ? `${t('Every')} ${d.interval_count ?? 1} ${t(RC_UNIT[d.interval_unit ?? 'month'] ?? '')}` : t(RC_FREQ[d.frequency] ?? d.frequency);
}
export function periodText(key: string, monthName: (ym: string) => string, fmtDate: (d: string) => string) {
  return /^\d{4}-\d{2}$/.test(key) ? monthName(key) : /^\d{4}-\d{2}-\d{2}$/.test(key) ? fmtDate(key) : key;
}
// What the request asks for, in one or a few plain lines.
export function crDetail(q: Cr, t: (p: string, v?: Record<string, string | number>) => string, sar: (h: number) => string, fmtDate: (d: string) => string): string {
  if (q.type === 'ADJUSTMENT' && q.amount_h != null) return `${t(q.amount_h < 0 ? 'Reduce by' : 'Increase by')} SAR ${sar(Math.abs(q.amount_h))}`;
  if (q.type === 'PAYMENT_REVERSAL' && q.payment_amount_h != null) return `${t('Payment of')} SAR ${sar(q.payment_amount_h)} · ${q.payment_date ? fmtDate(q.payment_date) : ''}`;
  if (q.type === 'RECURRING_EDIT' && q.changes) return q.changes.map((c) => `${t(RC_FIELD[c.k] ?? c.k)}: ${crVal(c.k, c.before, t, sar, fmtDate)} → ${crVal(c.k, c.after, t, sar, fmtDate)}`).join('\n');
  if (q.type === 'RECURRING_SPLIT' && q.split) return `${splitText(q.split.before, t)} → ${splitText(q.split.after, t)}`;
  if (q.type === 'RECURRING_NEW' && q.proposal) return `${t(rcType(q.proposal.payment_type))} · ${freqText(q.proposal, t)} · SAR ${sar(q.proposal.expected_amount_h)} · ${t('from')} ${fmtDate(q.proposal.start_date)}`;
  return '';
}
function crVal(k: string, v: unknown, t: (p: string) => string, sar: (h: number) => string, fmtDate: (d: string) => string): string {
  if (v == null || v === '') return '—';
  if (k === 'spread' || k === 'vat_included') return t(v ? 'Yes' : 'No');
  if (k === 'expected_amount_h' || k === 'prepaid_h') return `SAR ${sar(Number(v))}`;
  if (k === 'payment_type') return t(rcType(String(v)));
  if (k === 'frequency') return t(RC_FREQ[String(v)] ?? String(v));
  if (k === 'payment_method') return t(RC_METHOD[String(v)] ?? String(v));
  if (k === 'interval_unit') return t(Object.fromEntries(UNIT_PICK)[String(v)] ?? String(v));
  if (['start_date', 'end_date', 'prepaid_from', 'prepaid_until'].includes(k)) return fmtDate(String(v));
  if (typeof v === 'object') return String((v as { en?: string }).en ?? '');
  return String(v);
}
const splitText = (rows: SplitShow[], t: (p: string) => string) => (rows.length ? rows.map((r) => `${r.code} ${pct(r.percent_bp)}`).join(' · ') : t('No split (one cost center)'));

// ── cost-center split being written ──
export type SplitMode = 'PERCENT' | 'AMOUNT';
export interface SplitLine { cc: string; v: string }
const num = (v: string) => { const n = Number(String(v).replace(/,/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };
// The total so far and what is left, the way the website shows it. Percent rows must add up to 100, amount rows to the bill.
export function splitSums(rows: SplitLine[], mode: SplitMode, totalH: number) {
  const total = rows.reduce((a, r) => a + num(r.v), 0);
  if (mode === 'PERCENT') { const left = Math.round((100 - total) * 100) / 100; return { ok: left === 0, text: `${Math.round(total * 100) / 100}%`, leftText: left === 0 ? '' : `${Math.abs(left)}%`, over: left < 0 }; }
  const left = totalH - Math.round(total * 100);
  return { ok: left === 0, text: (Math.round(total * 100) / 100).toFixed(2), leftText: left === 0 ? '' : (Math.abs(left) / 100).toFixed(2), over: left < 0 };
}
// Equal shares, with the remainder given to the first rows so the total is exact.
export function equalSplit(n: number, mode: SplitMode, totalH: number): string[] {
  if (n < 1) return [];
  if (mode === 'PERCENT') { const each = Math.floor(10000 / n); return Array.from({ length: n }, (_, i) => String((each + (i < 10000 - each * n ? 1 : 0)) / 100)); }
  const each = Math.floor(totalH / n);
  return Array.from({ length: n }, (_, i) => ((each + (i < totalH - each * n ? 1 : 0)) / 100).toFixed(2));
}
// Rows as the server takes them.
export const splitBody = (rows: SplitLine[], mode: SplitMode) => rows.map((r) => (mode === 'PERCENT' ? { cost_center_id: Number(r.cc), percent: r.v.trim() } : { cost_center_id: Number(r.cc), amount: r.v.trim() }));
export const splitFrom = (rows: AllocRow[], mode: SplitMode): SplitLine[] =>
  rows.map((r) => ({ cc: String(r.cost_center_id), v: mode === 'AMOUNT' ? (r.amount_h == null ? '' : (r.amount_h / 100).toFixed(2)) : (r.percent_bp == null ? '' : String(r.percent_bp / 100)) }));

// The form: what is sent. Accounts give a reason; a locked schedule keeps its dates and frequency.
export function rcBody(v: Record<string, string>, locked: Rc | null) {
  const body: Record<string, unknown> = { ...v };
  if (locked) Object.assign(body, { frequency: locked.frequency, interval_count: locked.interval_count, interval_unit: locked.interval_unit, start_date: locked.start_date });
  body.backfill = v.backfill === '1';
  return body;
}

// ── links from the website's addresses to the native screens ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
const SEE = ['ACCOUNTANT', 'CFO', 'ADMIN'];
export function rcRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!SEE.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpMatchArray | null;
  if (path === '#/recurring/new') return role === 'ADMIN' ? null : { pathname: '/pay/recurring-form', params: {} };
  if ((m = path.match(/^#\/recurring\/(\d+)\/edit$/))) return role === 'ADMIN' ? null : { pathname: '/pay/recurring-form', params: { id: m[1] } };
  if ((m = path.match(/^#\/recurring\/(\d+)$/))) return { pathname: '/pay/recurring/[id]', params: { id: m[1] } };
  if (path === '#/recurring') return { pathname: '/pay/recurring', params: query };
  if ((m = path.match(/^#\/due-payments\/(\d+)$/))) return { pathname: '/pay/due/[id]', params: { id: m[1] } };
  if (path === '#/due-payments') return { pathname: '/pay/due', params: query };
  if (path === '#/change-requests') return { pathname: '/pay/changes', params: query };
  return null;
}
