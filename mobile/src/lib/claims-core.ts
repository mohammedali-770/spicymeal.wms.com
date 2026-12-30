// Purchases head-office staff paid from their own pocket (the website's claims.js, server src/expenseclaims.js): the words
// and rules shared by My Purchases, Staff Purchases and a settlement. Pure functions only, so they can be tested without a phone.
import type { Tone } from '@/components/ui';
import type { NativeRoute } from './orders-core';

export type EcStage = 'WITH_ACCOUNTS' | 'RETURNED' | 'ACCEPTED' | 'WITH_CFO' | 'TO_PAY' | 'PAID' | 'CANCELLED';
export type EsStatus = 'SUBMITTED' | 'APPROVED' | 'PAID' | 'REJECTED' | 'CANCELLED';
export interface Claim {
  id: number; code: string; staff_id: number; staff_name: string; staff_name_en: string | null; staff_no: string; job_title: string | null;
  purchase_date: string; shop_name: string | null; receipt_no: string | null; shop_vat_no: string | null; tax_invoice: number; amount_h: number; vat_h: number;
  category_id: number | null; category_en: string | null; category_ar: string | null; cost_center_id: number | null; cc_code: string | null; cc_name: string | null;
  branch_id: number | null; branch_name: string | null; what: string; why: string; status: string; stage: EcStage; check_note: string | null;
  settlement_id: number | null; settlement_code: string | null; paid_date: string | null; photos: number; created_by_name: string; duplicates?: number | Duplicate[]; can_edit?: boolean; can_check?: boolean; waits_admin?: boolean;
}
export interface Duplicate { kind: string; ref: string; href?: string; who: string | null; date: string | null; amount_h: number | null; reason: string }
export interface Photo { id: number; mime: string }
export interface Settlement {
  id: number; code: string; staff_id: number; staff_name: string; staff_name_en: string | null; staff_no: string; job_title: string | null; status: EsStatus; total_h: number; vat_h: number;
  pay_name: string | null; pay_bank_name: string | null; pay_iban: string | null; hr_iban_now?: string | null; notes: string | null; claims: number;
  created_at: string; created_by_name: string; approved_at: string | null; approved_by_name: string | null; rejected_at: string | null; rejected_by_name: string | null; reject_reason: string | null;
  paid_date: string | null; payment_ref: string | null; paid_from: string | null; bank_line_id: number | null; bank_line_code: string | null; bank_line_date: string | null;
  waits_admin?: boolean; items?: Claim[]; company?: { bank_accounts?: { bank: string | null; iban: string | null }[] };
  bank_candidates?: { id: number; txn_date: string; description: string; reference: string | null; account_name: string }[];
  can?: { approve: boolean; reject: boolean; pay: boolean; cancel: boolean; match: boolean; unmatch: boolean };
}
export interface ClaimOptions {
  today: string; my_staff_id: number | null; pick_person: boolean; ai: boolean; max_photos: number;
  staff: { id: number; name: string; name_en: string | null; job_title: string | null }[]; branches: { id: number; branch_name: string }[];
  categories: { id: number; parent_id: number | null; name_en: string; name_ar: string | null }[]; cost_centers: { id: number; code: string; name: string }[];
}
export interface Mine { claims: Claim[]; owed_h: number; waiting_h: number; paid_h: number; my_staff_id: number | null }
export interface Overview {
  claims: Claim[]; settlements: Settlement[]; staff: { id: number; name: string }[];
  to_settle: { staff_id: number; staff_name: string; staff_no: string; count: number; total_h: number; oldest: string }[];
  counts: { to_check: number; doubtful: number; accepted_h: number; with_cfo: number; to_decide?: number; to_pay_h: number; paid_month_h: number };
}

// The same words and colours as the website (EC_STAGE / ES_STATE in claims.js).
export const EC_STAGE: Record<EcStage, [string, Tone]> = {
  WITH_ACCOUNTS: ['Waiting for accounts', 'gold'], RETURNED: ['Returned — correct it', 'bad'], ACCEPTED: ['Accepted — to be settled', 'info'], WITH_CFO: ['With the CFO', 'gold'],
  TO_PAY: ['Approved — to pay', 'info'], PAID: ['Paid back', 'ok'], CANCELLED: ['Cancelled', 'plain'],
};
export const ES_STATE: Record<EsStatus, [string, Tone]> = {
  SUBMITTED: ['Waiting for CFO', 'gold'], APPROVED: ['Approved — to pay', 'info'], PAID: ['Paid', 'ok'], REJECTED: ['Returned', 'bad'], CANCELLED: ['Cancelled', 'plain'],
};
// waitsAdmin: a settlement with the CFO's own purchases is approved by the administrator, so it is not with the CFO.
export const ecStage = (s: string, waitsAdmin?: boolean): [string, Tone] => (s === 'WITH_CFO' && waitsAdmin ? ['With the administrator', 'gold'] : EC_STAGE[s as EcStage] ?? [s, 'plain']);
export const esState = (s: string, waitsAdmin?: boolean): [string, Tone] => (s === 'SUBMITTED' && waitsAdmin ? ['Waiting for the administrator', 'gold'] : ES_STATE[s as EsStatus] ?? [s, 'plain']);
export const EC_TABS: [string, string][] = [['check', 'To check'], ['settle', 'Accepted — to settle'], ['settlements', 'Settlements'], ['all', 'All purchases']];

export const HQ_ROLES = ['ACCOUNTANT', 'CFO', 'ADMIN', 'HR_MANAGER', 'MARKETING', 'GR_OFFICER', 'CALL_CENTER', 'MAINT_SUPERVISOR', 'EMPLOYEE'];
export const SEE_ROLES = ['ACCOUNTANT', 'CFO', 'ADMIN'];
// The person's name in the language of the screen.
export const ecPerson = (x: { staff_name: string; staff_name_en: string | null }, lang: string) => (lang === 'ar' ? x.staff_name : x.staff_name_en || x.staff_name);
// Where the purchase was for: a branch's name, or the words "Head office" (translated by the caller).
export const ecPlace = (c: Pick<Claim, 'branch_id' | 'branch_name'>, t: (s: string) => string) => (c.branch_id ? c.branch_name ?? '' : t('Head office'));
export const ecCategory = (c: Pick<Claim, 'category_en' | 'category_ar'>, lang: string) => (lang === 'ar' && c.category_ar ? c.category_ar : c.category_en ?? '');
// A purchase its owner may still correct or withdraw.
export const ecOpen = (stage: string) => stage === 'WITH_ACCOUNTS' || stage === 'RETURNED';
// What the person may do with a purchase (the website's buttons on Staff Purchases → To check). The server says who may check
// it: accounts, or the CFO for an accountant's, never the person whose purchase it is.
export const ecActions = (c: Pick<Claim, 'stage' | 'can_check'>, role: string | undefined) => ({
  accept: !!c.can_check && ecOpen(c.stage), back: !!c.can_check && c.stage === 'WITH_ACCOUNTS',
  cancel: role === 'ACCOUNTANT' && (ecOpen(c.stage) || c.stage === 'ACCEPTED'),
  other: role === 'ACCOUNTANT' && ecOpen(c.stage) && c.can_check === false,
});
// What the person is told at the top of a settlement.
export function esSay(s: Pick<Settlement, 'status' | 'bank_line_id' | 'waits_admin' | 'can'>, role: string | undefined): string {
  if (s.status === 'SUBMITTED' && s.waits_admin && !s.can?.approve) return 'The CFO’s own purchases are in this settlement, so the administrator approves it.';
  if (role === 'CFO' || s.can?.approve) return s.status === 'SUBMITTED' ? 'Check the purchases below, then approve or return.' : s.status === 'APPROVED' ? 'Approved. Transfer the money, then record the payment, or match the bank line when the statement arrives.' : 'Paid.';
  if (s.status === 'SUBMITTED') return 'Waiting for the CFO.';
  return s.status === 'PAID' && !s.bank_line_id ? 'Paid. Tie it to its line on the bank statement when it arrives.' : '';
}
// An IBAN the server masked ("…1234") stays as it is; a full one is grouped in fours.
export const ecIban = (iban: string | null) => (!iban ? '' : iban.startsWith('…') ? iban : iban.replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim());
// The VAT the person typed must sit on a tax invoice with a 15-digit seller number (the server's rule, checked before sending).
export function vatProblem(v: { vat?: string; tax_invoice?: string; shop_vat_no?: string }): string | null {
  const vat = Number(v.vat || 0);
  if (vat && (v.tax_invoice !== '1' || !v.shop_vat_no)) return "VAT can only be claimed on a tax invoice in the company's name that shows the seller's VAT number. Otherwise leave the VAT empty: the whole amount is the cost.";
  if (v.tax_invoice === '1' && v.shop_vat_no && !/^\d{15}$/.test(v.shop_vat_no)) return "The seller's VAT number has 15 digits";
  return null;
}

// Website links → the app's screens. Everyone at head office has My Purchases; accounts, the CFO and the administrator the rest.
export function claimsRoute(href: string, role: string | undefined): NativeRoute | null {
  const r = role ?? '';
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpMatchArray | null;
  if (path === '#/my-purchases' && HQ_ROLES.includes(r)) return { pathname: '/me/purchases', params: query };
  if ((m = path.match(/^#\/staff-claims\/(\d+)$/)) && SEE_ROLES.includes(r)) return { pathname: '/pay/claims/[id]', params: { id: m[1] } };
  if (path === '#/staff-claims' && SEE_ROLES.includes(r)) return { pathname: '/pay/claims', params: query };
  return null;
}
