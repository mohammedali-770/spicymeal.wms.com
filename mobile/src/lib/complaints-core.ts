// Complaint follow-up, native (the website's Marketing → All complaints and the branch's #/complaints):
// who owns a complaint, its deadline, the order, what the customer was given and its cost.
// Pure functions only, so they can be tested without a phone.
import type { NativeRoute } from './orders-core';

/** The branch's own page. Marketing and the administrator follow complaints up inside Marketing. */
export function complaintRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path] = href.split('?');
  return path === '#/complaints' && role === 'BRANCH' ? { pathname: '/complaints' } : null;
}

export interface Follow {
  started: boolean; state: 'OPEN' | 'SETTLED'; owner_id: number | null; owner_name: string | null; due_day: string; late: boolean; days_left: number | null;
  order_ref: string | null; customer_phone?: string | null; fault: string; comp_kind: string; comp_cost_h: number; comp_note: string | null;
  branch_note: string | null; branch_note_by_name: string | null; branch_note_at: string | null; outcome: string | null; settled_day: string | null; settled_by_name: string | null;
}
export interface MineRow { id: number; day: string; channel: string; topic: string; author: string | null; comment_text: string; follow: Follow }
export interface Mine { today: string; keep_days: number; complaints: MineRow[]; open: number; late: number }
export interface CpOwner { id: number; name: string; role: string }
export interface CpBranchRow { branch_id: number | null; branch_name: string | null; complaints: number; open: number; late: number; fault: number; compensated: number; cost_h: number }
export interface CpReport {
  from: string; to: string; totals: { complaints: number; open: number; late: number; fault: number; no_owner: number; compensated: number; cost_h: number };
  branches: CpBranchRow[]; kinds: { kind: string; n: number; cost_h: number }[];
}

// The website's words. (## marks a word that already means something else in the app; only the part before it is shown)
export const CP_COMP: Record<string, string> = { NONE: 'No compensation', REFUND: 'Money back', REPLACEMENT: 'Meal replaced', FREE_ITEM: 'Free item', VOUCHER: 'Voucher for the next order', OTHER: 'Something else' };
export const CP_FAULT: Record<string, string> = { UNKNOWN: 'Not decided yet', BRANCH: 'Yes, the branch was at fault', NOT_BRANCH: 'No, the branch was not at fault' };
export const CP_SETTLED = 'Settled##complaint';

export type CpTone = 'ok' | 'bad' | 'warn';
/** The state of a follow-up as the website's badge: settled, past the deadline, or still to settle. */
export function followState(f: Pick<Follow, 'state' | 'late'>): [string, CpTone] {
  if (f.state === 'SETTLED') return [CP_SETTLED, 'ok'];
  return f.late ? ['Past the deadline', 'bad'] : ['To settle', 'warn'];
}

const sar2 = (h: number) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** What the website prints under the badge: the date, the owner, the order and what was given. */
export function followLines(f: Follow, t: (phrase: string) => string, day: (d: string | null) => string): string[] {
  const o: string[] = [];
  if (f.state === 'SETTLED') o.push(`${t('Settled on')} ${day(f.settled_day)}${f.late ? ` · ${t('After the deadline')}` : ''}`);
  else o.push(`${t('Deadline')}: ${day(f.due_day)}`);
  o.push(`${t('Person responsible')}: ${f.owner_name ?? t('Nobody yet')}`);
  if (f.order_ref) o.push(`${t('Order')}: ${f.order_ref}`);
  if (f.comp_kind !== 'NONE') o.push(`${t(CP_COMP[f.comp_kind] ?? f.comp_kind)} · ${sar2(f.comp_cost_h)} ${t('SAR')}`);
  return o;
}

/** What the follow-up form sends, like the website's: no cost and no details when nothing was given. */
export function followBody(v: Record<string, string | undefined>): Record<string, unknown> {
  const kind = v.comp_kind || 'NONE';
  return {
    owner_id: v.owner_id ?? '', due_day: v.due_day ?? '', order_ref: v.order_ref ?? '', customer_phone: v.customer_phone ?? '', comp_kind: kind,
    ...(kind === 'NONE' ? {} : { comp_cost: v.comp_cost ?? '', comp_note: v.comp_note ?? '' }),
    fault: v.fault || 'UNKNOWN', outcome: v.outcome ?? '', settle: v.settle === '1',
  };
}

/** One line of the report card for a branch. */
export function reportLine(b: CpBranchRow, t: (phrase: string, vars?: Record<string, string | number>) => string): string {
  const o = [`${t('To settle')} ${b.open}`];
  if (b.late) o.push(`${t('Past the deadline')} ${b.late}`);
  if (b.fault) o.push(`${t('Branch at fault')} ${b.fault}`);
  if (b.compensated) o.push(`${t('Compensated')} ${b.compensated} · ${sar2(b.cost_h)} ${t('SAR')}`);
  return o.join(' · ');
}
export const cpSar = sar2;
