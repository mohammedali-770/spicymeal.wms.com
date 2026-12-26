// Money Received: each way customers pay, from the sale to the bank, worked out by the server (the website's
// public/moneyin.js). Pure functions only, so they can be tested without a phone.
import { csvOf, sarNum } from './books-core.ts';
import type { Tone } from './locate-core.ts';
import type { NativeRoute } from './orders-core';

export type MiChannel = 'ANB' | 'HALA' | 'MOYASAR' | 'LOCATE' | 'CASH';
export type MiPlace = MiChannel | 'NONE';
export type MiState = 'AT_BANK' | 'NOT_SEEN' | 'NO_STATEMENT';
export interface MiRow {
  channel: MiChannel; tills_h: number | null; sold_h: number | null; fees_h: number | null; expected_h: number | null; banked_h: number | null; left_h: number | null;
  up_to: string | null; loose_h: number; late: boolean; unseen_h?: number; against?: { from: string; to: string; diff_h: number } | null;
  fee_bp?: number | null; taken_h?: number; held_h?: number | null; held_at?: string | null; branches?: number; not_sent_h?: number;
  diff_h?: number; at_branch_h?: number; collector_h?: number;
}
export interface MiLine {
  id: number; code: string; txn_date: string; account_name: string; description: string; reference: string | null; amount_h: number; direction: 'CREDIT' | 'DEBIT';
  channel: MiPlace | null; by: 'TRANSFER' | 'HAND' | 'WORDS' | 'BANK' | null; hint: { channel: MiChannel; words: string } | null;
}
export interface MiTransfer {
  channel: MiChannel; day: string | null; period: string | null; branch_name: string | null; invoice_id: number | null; amount_h: number; ref: string | null; state: MiState;
  bank: { date: string; account: string; code: string } | null;
}
export interface MiMonth {
  month: string; from: string; to: string; rows: MiRow[]; totals: { sold_h: number; fees_h: number; expected_h: number; banked_h: number; left_h: number };
  tills: { n: number; first: string | null; last: string | null }; statements: { id: number; name: string; last4: string | null; last: string | null }[];
  transfers: MiTransfer[]; open: { n: number; amount_h: number; rows: MiLine[] }; placed: { n: number; rows: MiLine[] };
  rules: { id: number; words: string; direction: 'CREDIT' | 'DEBIT'; channel: MiPlace; by_name: string }[]; fee_bp: number | null; can: { fee: boolean };
}

export const MI_CHANNEL: Record<MiPlace, string> = { ANB: 'ANB card machines', HALA: 'Hala card machines', MOYASAR: 'LazyWait app (Moyasar)', LOCATE: 'Locate', CASH: 'Cash', NONE: 'Not sales money' };
export const MI_STATE: Record<MiState, [string, Tone]> = { AT_BANK: ['At the bank', 'ok'], NOT_SEEN: ['Not seen at the bank', 'bad'], NO_STATEMENT: ['No bank statement yet', 'plain'] };
export const MI_BY = { TRANSFER: 'Same amount as a transfer', HAND: 'Placed by hand', WORDS: 'Placed by its words', BANK: 'ANB’s own wording for its card machines' };
const NOT_HERE: Record<MiChannel, string> = {
  ANB: 'The bank’s card machine report is not here for this month', HALA: 'Hala’s statement is not here for this month', MOYASAR: 'Moyasar’s files are not here for this month',
  LOCATE: 'Locate’s invoices are not here for this month', CASH: 'No till closings in this month',
};

// The short remarks under a way of paying: the words, then a day, an amount or a number. warn = it needs a look.
export interface MiNote { text: string; day?: string | null; h?: number; n?: number; warn?: boolean }
export function miNotes(r: MiRow): MiNote[] {
  const out: MiNote[] = [], add = (text: string, h?: number, warn = false) => { out.push({ text, h, warn }); };
  if (r.sold_h === null) add(NOT_HERE[r.channel], undefined, !!r.tills_h);
  if (r.channel === 'ANB' && r.sold_h !== null) {
    if (r.fee_bp == null && !r.taken_h) add('The bank’s fee is not known, so “should arrive” is before the fee');
    if (r.fee_bp == null && r.taken_h) add('Fees as the bank took them on the statement', r.taken_h);
    if (r.fee_bp != null && r.taken_h) add('Fees the bank took in lines of their own', r.taken_h);
    if (r.banked_h === null) add('No bank lines are placed here yet. Place them below.', undefined, true);
  }
  if (r.channel === 'HALA') {
    if (r.held_h != null) out.push({ text: 'Still in our Hala account on', day: r.held_at, h: r.held_h, warn: r.held_h > 0 });
    if (r.unseen_h) add('Transferred by Hala, not seen at the bank', r.unseen_h, r.late);
  }
  if (r.channel === 'MOYASAR' && r.unseen_h) add('Transferred by Moyasar, not seen at the bank', r.unseen_h, r.late);
  if (r.channel === 'LOCATE' && r.sold_h !== null) {
    out.push({ text: 'Branches with an invoice', n: r.branches ?? 0 });
    if (r.unseen_h) add('Transferred by Locate, not seen at the bank', r.unseen_h, r.late);
    if (Math.abs(r.not_sent_h ?? 0) > 100) add('Not transferred by Locate, by its own invoices', r.not_sent_h, (r.not_sent_h ?? 0) > 0);
  }
  if (r.channel === 'CASH' && r.sold_h !== null) {
    if (r.at_branch_h) add('Still at the branches', r.at_branch_h);
    if (r.collector_h) add('With the cash collector', r.collector_h);
    if (r.unseen_h) add('Deposited, not seen at the bank', r.unseen_h, r.late);
    if (r.diff_h) add(r.diff_h < 0 ? 'Short when the collector counted it' : 'Over when the collector counted it', Math.abs(r.diff_h), r.diff_h < 0);
  }
  if (r.loose_h) add('Also reached the bank, but fits no transfer here', r.loose_h, true);
  if (r.up_to && r.channel !== 'CASH') out.push({ text: 'Files here up to', day: r.up_to });
  return out;
}
// A provider against the tills: the words, and the difference unless it is under one riyal.
export function miAgainst(diff_h: number): { text: string; h?: number } {
  return Math.abs(diff_h) <= 100 ? { text: 'Same' } : { text: diff_h < 0 ? 'Provider has less' : 'Provider has more', h: Math.abs(diff_h) };
}
// A line found by the amount of a transfer, or a fee, is not placed by hand.
export const canPlace = (l: Pick<MiLine, 'by' | 'direction'>) => l.by !== 'TRANSFER' && l.direction === 'CREDIT';

export function moneyInCsv(o: Pick<MiMonth, 'rows'>, t: (phrase: string) => string): string {
  return csvOf(['Paid by', 'On the tills SAR', 'Paid by customers SAR', 'Fees SAR', 'Should arrive SAR', 'Reached the bank SAR', 'Still to arrive SAR'].map(t),
    o.rows.map((r) => [t(MI_CHANNEL[r.channel]), ...[r.tills_h, r.sold_h, r.fees_h, r.expected_h, r.banked_h, r.left_h].map(sarNum)]));
}

// Website links → the app's screen.
export function moneyInRoute(href: string, role: string | undefined): NativeRoute | null {
  if (role !== 'ACCOUNTANT' && role !== 'CFO' && role !== 'ADMIN') return null;
  const [path, q = ''] = href.split('?');
  return path === '#/money-received' ? { pathname: '/money-received', params: Object.fromEntries(new URLSearchParams(q)) } : null;
}
