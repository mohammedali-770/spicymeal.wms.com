// Payments, native (the website's payment requests, supplier accounts and payables calendar in public/finance.js).
// Pure functions only, so they can be tested without a phone.
import type { Tone } from './me-core';

// ── words ──
export const PR_STATE: Record<string, [string, Tone]> = {
  SUBMITTED: ['Waiting for CFO', 'gold'], APPROVED: ['Approved — to pay', 'info'], PAID: ['Paid', 'ok'], REJECTED: ['Returned', 'bad'], CANCELLED: ['Cancelled', 'plain'],
};
export const prState = (s: string): [string, Tone] => PR_STATE[s] ?? [s, 'plain'];
export const PAY_BUCKET: Record<string, string> = { OVERDUE: 'Overdue', THIS_WEEK: 'Due in the next 7 days', NEXT_WEEK: 'Due the week after', LATER: 'Later', NO_DATE: 'No due date' };
export const PAY_STAGE: Record<string, [string, Tone]> = {
  WAITING_CFO: ['Waiting for CFO', 'gold'], WAITING_OWNER: ['Waiting for administrator', 'gold'], TO_PAY: ['Approved — to pay', 'info'], CHECKED: ['Checked', 'info'],
  TO_CHECK: ['To check', 'gold'], NEEDS_DETAILS: ['Needs details', 'plain'], ESTIMATE: ['Estimate', 'plain'], PART_PAID: ['Partly paid', 'gold'], TO_TAKE_OFF: ['To take off', 'info'],
};
export const PAY_KIND: Record<string, string> = { REQUEST: 'Payment request', INVOICE: 'Supplier invoice', MAINTENANCE: 'Maintenance bill', RECURRING: 'Recurring payment', ASSET: 'Equipment', RETURN: 'Goods returned', OPENING: 'Owed from before' };
export const openingState = (s: string): [string, Tone] => (s === 'PAID' ? ['Paid', 'ok'] : s === 'IN_REQUEST' ? ['In payment request', 'warn'] : s === 'PARTLY' ? ['Partly paid', 'info'] : ['To pay', 'gold']);
export const RC_STATUS: Record<string, [string, Tone]> = {
  UPCOMING: ['Upcoming', 'plain'], DUE: ['Due', 'info'], PARTIALLY_PAID: ['Partly paid', 'gold'], INVOICE_RECEIVED: ['Invoice received', 'gold'], PAID: ['Paid', 'ok'], OVERDUE: ['Overdue', 'bad'], CANCELLED: ['Cancelled', 'plain'],
};
export const REQUEST_TABS: [string, string][] = [['', 'All'], ['SUBMITTED', 'Waiting for CFO'], ['APPROVED', 'Approved'], ['PAID', 'Paid'], ['REJECTED', 'Returned']];
// The tab a person lands on: the CFO on what waits for them, the administrator on approved (above the limit), accounts on all.
export const defaultTab = (role?: string) => (role === 'CFO' ? 'SUBMITTED' : role === 'ADMIN' ? 'APPROVED' : '');

// ── types (what the API sends) ──
export interface PrRow {
  id: number; number: string; status: string; subtotal_h: number; vat_h: number; total_h: number; due_date: string | null; created_at: string; paid_date: string | null;
  payment_ref: string | null; paid_from: string | null; needs_owner: number | boolean; owner_approved_at: string | null; supplier_name: string; created_by_name: string; invoices: number;
}
export interface Supplier { id: number; supplier_name: string; active: number | boolean; iban: string | null; bank_name?: string | null; payment_terms_days: number | null; payment_terms_day?: number | null; contact_name?: string | null; phone?: string | null; email?: string | null; address?: string | null; cr_number?: string | null; vat_number?: string | null }
export interface Company { company_name: string; vat_rate_bp: number; bank_accounts?: { bank: string | null; iban: string | null }[] }
export interface PayableReceipt { id: number; received_date: string; invoice_no: string | null; source_name: string; source_code: string; total_h: number | null; unpriced: number; ready: boolean; due_date?: string | null }
export interface PayableJob { id: number; number: string; done_at: string | null; invoice_no: string | null; title: string; location_name: string; bill_state: string; cost_h: number | null; ready: boolean; due_date?: string | null }
// an invoice owed from before the books started: its amount already includes VAT
export interface OpeningInvoice { id: number; invoice_no: string; invoice_date: string; due_date: string | null; amount_h: number; requested_h?: number; paid_h?: number; left_h?: number }
export interface OpeningRow extends OpeningInvoice { supplier_id: number; supplier_name: string; due_from_terms: boolean; state: string; request_id: number | null; request_number: string | null }
export interface OpeningBalances {
  as_at: string; can_edit: boolean; closed: boolean; totals: { total_h: number; paid_h: number; left_h: number }; rows: OpeningRow[];
  by_supplier: { supplier_id: number; supplier_name: string; invoices: number; total_h: number; paid_h: number }[]; maybe_twice: { supplier_id: number; supplier_name: string; deliveries: number }[];
}
export interface PayableReturn { id: number; adj_date: string; quantity: number; item_code: string; item_name: string; item_name_ar?: string | null; amount_h: number | null }
export interface PayableAsset { id: number; code: string; name: string; acquired_date: string; invoice_no: string | null; amount_h: number; ready: boolean; due_date?: string | null }
export interface PrLine { item_code: string; item_name: string; item_name_ar?: string | null; unit: string | null; quantity: number; unit_cost_h: number; amount_h: number }
export interface Pr extends PrRow {
  supplier: Supplier; company: Company; add_vat: number | boolean; vat_rate_bp: number; notes: string | null;
  approved_by_name: string | null; approved_at: string | null; owner_approved_by_name: string | null; rejected_by_name: string | null; rejected_at: string | null; reject_reason: string | null; paid_by_name: string | null;
  receipts: { id: number; received_date: string; invoice_no: string | null; received_by_name: string; source_name: string; source_code: string; amount_h: number; lines: PrLine[] }[];
  jobs?: { id: number; number: string; done_at: string | null; invoice_no: string | null; title: string; location_name: string; category_label: string; work_note: string | null; asset_name: string | null; asset_tag: string | null; amount_h: number }[];
  opening?: { id: number; invoice_no: string; invoice_date: string; amount_h: number }[];
  assets?: { id: number; code: string; name: string; acquired_date: string; invoice_no: string | null; amount_h: number }[];
  returns?: { id: number; adj_date: string; quantity: number; item_code: string; item_name: string; item_name_ar?: string | null; amount_h: number }[];
  history: { at: string; user_name: string | null; summary: string }[];
}
export interface PayRow { bucket: string; due_date: string | null; supplier_name: string; kind: string; title: string | null; ref: string; stage: string; amount_h: number | null; href: string }
export interface Payables {
  today: string; total_h: number; vat_rate_bp: number; no_terms: number; unpriced: number; amount_unknown: number; recurring_h: number;
  buckets: Record<string, { amount_h: number; count: number }>; rows: PayRow[];
  by_supplier: { supplier_name: string; count: number; next_due: string | null; overdue_h: number; amount_h: number }[];
}
export interface SupplierAccRow {
  id: number; supplier_name: string; active: number | boolean; has_iban: boolean | number; owed_h: number; to_check_h: number; to_check_count: number; ready_h: number; ready_count: number;
  waiting_h: number; waiting_count: number; paid_year_h: number; last_paid: string | null; last_delivery: string | null;
}
export interface SupplierAccounts { today: string; totals: { owed_h: number; to_check_h: number; ready_h: number; waiting_h: number; paid_year_h: number }; rows: SupplierAccRow[] }
export interface SupplierAccount {
  today: string; from: string; to: string; supplier: Supplier;
  summary: { owed_h: number; to_check_h: number; ready_h: number; waiting_h: number; overdue_h: number; bills_due_h: number; paid_in_range_h: number };
  invoices: { id: number; received_date: string; invoice_no: string | null; source_name: string; state: string; request_number: string | null; total_h: number | null; unpriced: number }[];
  opening?: (OpeningInvoice & { state: string; request_number: string | null })[];
  requests: { id: number; number: string; status: string; due_date: string | null; total_h: number; paid_date: string | null; payment_ref: string | null; bank_line_id: number | null; bank_line_code: string | null }[];
  bills: { id: number; code: string; name: string; period_key: string; invoice_no: string | null; due_date: string; status: string; amount_h: number; estimated: number | boolean; outstanding_h: number }[];
  statement: { opening_h: number; closing_h: number; rows: { entry_id: number; d: string; ref: string | null; memo: string | null; charged_h: number; paid_h: number; balance_h: number }[] };
}

// ── rules ──
// Approved by the CFO but above the limit: the administrator approves it before it can be paid.
export const waitOwner = (p: Pick<PrRow, 'status' | 'needs_owner' | 'owner_approved_at'>) => p.status === 'APPROVED' && !!p.needs_owner && !p.owner_approved_at;
export const overdue = (p: Pick<PrRow, 'due_date' | 'status'>, today: string) => !!p.due_date && p.due_date < today && ['SUBMITTED', 'APPROVED'].includes(p.status);
// What this person can do on a request, as the website shows it.
export function prActions(p: Pick<PrRow, 'status' | 'needs_owner' | 'owner_approved_at'>, role?: string) {
  const wo = waitOwner(p);
  return {
    approve: role === 'CFO' && p.status === 'SUBMITTED',
    ownerApprove: role === 'ADMIN' && wo,
    paid: role === 'CFO' && p.status === 'APPROVED' && !wo,
    reject: (role === 'CFO' && (p.status === 'SUBMITTED' || (p.status === 'APPROVED' && !wo))) || (role === 'ADMIN' && wo),
    cancel: role === 'ACCOUNTANT' && p.status === 'SUBMITTED',
  };
}
// The new request's totals: what is ticked, with VAT added when asked (rate in basis points).
/** `returned` (goods given back) comes off before VAT; `equipment` has its VAT already, as do the invoices owed from before the books started, so both are passed there. */
export function requestTotal(amounts: number[], vatBp: number, addVat: boolean, returned = 0, equipment = 0) {
  const goods = amounts.reduce((a, x) => a + x, 0) - returned;
  const vat = addVat ? Math.round((goods * vatBp) / 10000) : 0, sub = goods + equipment;
  return { sub, vat, total: sub + vat };
}
// A supplier's payment terms as shown: [words, number], for t(words, { n }).
export const termsText = (s: { payment_terms_days?: number | null; payment_terms_day?: number | null }): [string, { n: number }] | null =>
  (s.payment_terms_day ? [s.payment_terms_day === 1 ? 'Start of the next month' : 'Day {n} of the next month', { n: s.payment_terms_day }] : s.payment_terms_days != null ? ['{n} days', { n: s.payment_terms_days }] : null);
// The due date of a request to a supplier paid on a day of the next month: the first of its invoices to fall due.
export const firstDue = (dates: (string | null | undefined)[]) => dates.filter((d): d is string => !!d).sort()[0] ?? '';
export const acctLabel = (a: { bank: string | null; iban: string | null }) => [a.bank, a.iban].filter(Boolean).join(' · ');
export const ibanSpaced = (iban: string) => iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
export const addDays = (d: string, n: number) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// ── links from the website's addresses to the native screens ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
const PR_ROLES = ['ACCOUNTANT', 'CFO', 'ADMIN'];
export function payRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  const r = role ?? '';
  let m: RegExpMatchArray | null;
  if (path === '#/requests/new' && r === 'ACCOUNTANT') return { pathname: '/pay/new', params: query };
  if ((m = path.match(/^#\/requests\/(\d+)$/)) && PR_ROLES.includes(r)) return { pathname: '/pay/request/[id]', params: { id: m[1] } };
  if (path === '#/requests' && PR_ROLES.includes(r)) return { pathname: '/pay', params: query };
  if ((m = path.match(/^#\/supplier-accounts\/(\d+)$/)) && PR_ROLES.includes(r)) return { pathname: '/pay/supplier/[id]', params: { id: m[1], ...query } };
  if (path === '#/supplier-accounts' && PR_ROLES.includes(r)) return { pathname: '/pay/suppliers', params: query };
  if (path === '#/payables' && ['ACCOUNTANT', 'CFO'].includes(r)) return { pathname: '/pay/payables' };
  if (path === '#/opening-balances' && ['ACCOUNTANT', 'CFO'].includes(r)) return { pathname: '/pay/opening' };
  return null;
}
