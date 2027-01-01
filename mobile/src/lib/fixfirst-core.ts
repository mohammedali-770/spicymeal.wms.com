// Fix First in the app: the ranked list on My Day for the administrator and the CFO (the website shows the same on its home
// page, public/launcher.js). The server ranks it; here are only the words. No value imports, so the tests run in node.

export type FfLevel = 'NOW' | 'TODAY' | 'SOON';
export interface FfLine { key: string; level: FfLevel; n: number; amount_h: number | null; no_amount: number; names: string[]; labels: (string | null)[]; more: number; title_en: string | null; title_ar: string | null; date: string | null; href: string }
export interface FfList { today: string; lines: FfLine[]; failed: { key: string; href: string }[] }

export const ffSees = (role: string | undefined) => role === 'ADMIN' || role === 'CFO';
export const FF_TOP = 5;   // the rest opens with a press
export const FF_LEVEL: Record<FfLevel, [string, 'bad' | 'warn' | 'plain']> = { NOW: ['Act now', 'bad'], TODAY: ['Waiting for you', 'warn'], SOON: ['Coming up', 'plain'] };
// the same words as FF_TITLE on the website
export const FF_TITLE: Record<string, string> = {
  TILLS: 'Tills and licences that need action now', EINVOICES: 'Invoices to companies that ZATCA has not accepted', EINVOICES_TILL: 'Tax invoices of till sales to companies that ZATCA has not accepted', ORDERS_LATE: 'Branch orders the warehouse has not accepted in time', RECURRING_LATE: 'Recurring payments past their due date',
  BILLS_LATE: 'Supplier bills past their due date', CASH_LATE: 'Branches with cash not collected for more than 3 days', TILL_DIFF: 'Till closings with cash short or over by SAR 100 or more, not reviewed yet',
  COMPLAINTS_LATE: 'Complaints past their deadline', PAPERS_ENDED: 'Documents that have expired', MY_REQUESTS_LATE: 'Requests to you past their due date', PAY_APPROVE: 'Payment requests waiting for your approval',
  PO_APPROVE: 'Purchase orders waiting for your approval', QUOTE_PRICES: 'Quotes waiting for you to approve the price', HANDBOOK: 'Handbook pages waiting for you to publish them',
  CHANGES: 'Changes to recurring payments waiting for your decision', CASH_CHANGED: 'Till closings that changed after their cash was collected',
  SALES_ALERTS: 'High sales alerts still open', LISTS_MISSED: 'Checklists missed yesterday', LISTS_PROBLEMS: 'Problems from yesterday’s checklists, with no maintenance job',
  PAPERS_SOON: 'Documents that expire within 7 days, with no GR task yet', TILLS_WATCH: 'Tills and licences to look at', BILLS_WEEK: 'Supplier bills due within 7 days', RECURRING_WEEK: 'Recurring payments due within 7 days',
};

type Tr = (phrase: string, vars?: Record<string, string | number>) => string;
/** The grey line under a title: who or what it is about, and since when (or, for what is coming, the first day). */
export function ffDetail(l: FfLine, lang: string, t: Tr, date: (d: string) => string): string {
  const one = (lang === 'ar' && l.title_ar) || l.title_en;
  const who = one || l.names.map((n, i) => [l.labels[i] ? t(l.labels[i]) : '', n].filter(Boolean).join(': ')).join(lang === 'ar' ? '، ' : ', ');
  return [who + (l.more ? ` ${t('and {n} more', { n: l.more })}` : ''), l.date ? t(l.level === 'SOON' ? 'First on {d}' : 'Since {d}', { d: date(l.date) }) : '', l.no_amount ? t('{n} without an amount yet', { n: l.no_amount }) : ''].filter(Boolean).join(' · ');
}
/** The lines this person can open: an application the administrator has hidden from them takes its lines with it. */
export const ffLines = <L extends { href: string }>(lines: L[], hidden: (href: string) => boolean) => lines.filter((l) => !hidden(l.href.split('?')[0]));
