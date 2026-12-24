// Tills & Licences in the app (the website's #/till-watch, CFO and administrator): what to look at, the ERP's own tills,
// the e-invoices they send to ZATCA, and the licence list the administrator keeps. No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

export const TW_ROLES = ['ADMIN', 'CFO'];
export const TW_TABS: [TwTab, string][] = [['look', 'To look at'], ['tills', 'Tills'], ['einvoices', 'E-invoices'], ['licences', 'Licences']];
export type TwTab = 'look' | 'tills' | 'einvoices' | 'licences';
export const twTab = (v: string | undefined): TwTab => (TW_TABS.some(([k]) => k === v) ? (v as TwTab) : 'look');

export function tillWatchRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  if (path !== '#/till-watch' || !TW_ROLES.includes(role ?? '')) return null;
  const tab = new URLSearchParams(q).get('tab') ?? undefined;
  return { pathname: '/reports/tills', params: tab && twTab(tab) === tab ? { tab } : {} };
}

type Tone = 'ok' | 'bad' | 'plain';
export interface TwIssue { id: number; rule: string; severity: 'HIGH' | 'WARN'; branch_id: number | null; branch_name: string | null; title_en: string; title_ar: string; first_seen: string }
export interface TwTill { id: number; branch_id: number; branch_name: string; name: string; letter: string; training: boolean; linked: boolean; last_seen_at: string | null; last_sale_at: string | null;
  zatca_status: string; einvoice_ready: boolean; state: string; days_unseen: number | null }
export interface TwEinvRow { branch_id: number; branch_name: string; total: number; reported: number; warned: number; waiting: number; late: number; rejected: number; failed: number }
export interface TwStuck { id: number; branch_id: number; branch_name: string; number: string | null; till: string; kind: string; status: string; tries: number | null; received_at: string; why: string | null }
export interface TwLicence { id: number; name: string; ends_on: string; notes: string | null; days_left: number }
export interface TwOverview { can: { edit: boolean }; issues: TwIssue[]; tills: TwTill[]; einvoices: { rows: TwEinvRow[]; stuck: TwStuck[]; from: string; to: string }; licences: TwLicence[];
  counts: { issues: number; urgent: number; tills_in_use: number; tills_quiet: number; einvoices_bad: number; licences_soon: number } }

// the same words and colours as the website
export const TW_STATE: Record<string, [string, Tone]> = { in_use: ['In use', 'ok'], quiet: ['Quiet', 'bad'], idle: ['Not in use', 'plain'], not_linked: ['No iPad linked', 'plain'], training: ['Training', 'plain'] };
// an invoice's status and a till's link to ZATCA, in Branch POS's own words
export const TW_EINV: Record<string, string> = { REJECTED: 'Refused', FAILED: 'Not sent', LATE: 'Waiting over 24 hours' };
export const TW_ZATCA: Record<string, string> = { NONE: 'Not linked', COMPLIANCE: 'Checks running', READY: 'Linked' };
export const TW_KIND: Record<string, string> = { INVOICE: 'Invoice', CREDIT: 'Credit note' };

/** The line to look at in the reader's language (the server words both, since they name branches and days). */
export const twTitle = (i: Pick<TwIssue, 'title_en' | 'title_ar'>, lang: string) => (lang === 'ar' ? i.title_ar || i.title_en : i.title_en);
/** A licence's state, in the words of the other licence lists (Maintenance, Government Relations), and how far its last day is. */
export function twLicState(l: Pick<TwLicence, 'days_left'>): { label: string; tone: Tone; left: [string, number | null] } {
  const d = l.days_left;
  const left: [string, number | null] = d < 0 ? ['{n} days ago', -d] : d === 0 ? ['today', null] : ['in {n} days', d];
  return d < 0 ? { label: 'Expired', tone: 'bad', left } : d <= 30 ? { label: 'Expiring soon', tone: d <= 7 ? 'bad' : 'plain', left } : { label: 'Valid', tone: 'ok', left };
}
/** The tills of one branch after another, in the order the server sends them. */
export function twByBranch(tills: TwTill[]): { branch_id: number; branch_name: string; tills: TwTill[] }[] {
  const out: { branch_id: number; branch_name: string; tills: TwTill[] }[] = [];
  for (const t of tills) {
    const last = out[out.length - 1];
    if (last && last.branch_id === t.branch_id) last.tills.push(t); else out.push({ branch_id: t.branch_id, branch_name: t.branch_name, tills: [t] });
  }
  return out;
}
/** What the licence form sends. */
export const twLicenceBody = (v: Record<string, string>) => ({ name: (v.name ?? '').trim(), ends_on: v.ends_on ?? '', notes: (v.notes ?? '').trim() });
