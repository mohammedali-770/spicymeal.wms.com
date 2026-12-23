// Payments dashboard, payment reports (weekly, monthly, two periods compared), the payment calendar with reminders and
// expense alerts, native (the website's public/payreports.js). Pure functions only, so they can be tested.
import type { Occ } from './rc-core';
import type { Tone } from './me-core';

type Tr = (p: string, v?: Record<string, string | number>) => string;

export const PR_ALERT: Record<string, string> = { NOT_SETTLED: 'Overdue and not paid', MISSING_INVOICE: 'Invoice not recorded', REPEATED_INVOICE: 'Invoice number used more than once', DIFFERS_FROM_FIXED: 'Invoice differs from the fixed amount',
  SPLIT_MISMATCH: 'Split does not match the amount', ABOVE_AVERAGE: 'Higher than usual', COST_CENTER_HIGH: 'Cost center higher than usual' };
export const PR_STAGE: Record<string, [string, Tone]> = { overdue: ['Overdue', 'bad'], d0: ['Due today', 'gold'], d1: ['Due tomorrow', 'gold'], d3: ['Due within 3 days', 'info'], d7: ['Due within 7 days', 'plain'] };
export const PR_TABS: [string, string][] = [['weekly', 'Weekly'], ['monthly', 'Monthly'], ['compare', 'Compare periods']];
export const PR_GROUPS: [string, string][] = [['category', 'Category'], ['cc', 'Cost center'], ['payee', 'Who is paid'], ['type', 'Fixed and variable']];
export const PR_FIGURES: [string, string][] = [['Expenses falling due (SAR)', 'expense_h'], ['Expected (SAR)', 'expected_h'], ['Invoiced (SAR)', 'invoiced_h'], ['Payments made (SAR)', 'paid_h'], ['Still to pay (SAR)', 'outstanding_h'], ['Overdue (SAR)', 'overdue_h']];
export const PR_EVA: [string, string][] = [['Expected (SAR)', 'expected_h'], ['Invoiced (SAR)', 'invoiced_h'], ['Still an estimate (SAR)', 'estimate_h'], ['Paid in the period (SAR)', 'paid_h'], ['Still to pay (SAR)', 'outstanding_h']];

export interface Figures { expense_h: number; expected_h: number; invoiced_h: number; estimate_h: number; paid_h: number; outstanding_h: number; overdue_h: number; periods: number; estimates: number; payments: number; from?: string; to?: string }
export interface Group { key: string; label: string | null; label_ar?: string | null; to?: string; expense_h: number; paid_h: number; outstanding_h: number; b_expense_h?: number }
export interface PrOptions { categories: { id: number; name_en: string; name_ar: string | null }[]; cost_centers: { id: number; code: string; name: string }[]; payees: { key: string; label: string | null }[] }
export interface PrFilters { category_id: string; cost_center_id: string; payee: string }
export type Row = Occ & { amount_h: number; still_h?: number };
export interface Dashboard { today: string; from: string; to: string; filters: PrFilters; options: PrOptions;
  overview: { week: { from: string; to: string; expected_h: number; paid_h: number }; month: { expected_h: number; paid_h: number }; outstanding_invoices: { count: number; amount_h: number }; overdue: { count: number; amount_h: number };
    unmatched_bank: { count: number; amount_h: number }; commitments: { monthly_h: number; count: number } };
  range: Figures; previous: Figures & { from: string; to: string }; upcoming: { days: number; amount_h: number; count: number }[];
  by_category: Group[]; by_cost_center: Group[]; by_payee: Group[]; by_type: Group[]; by_month: Group[]; by_week: Group[]; overdue_list: Row[]; upcoming_list: Row[] }
export interface Alert { kind: string; certainty: 'FACT' | 'POSSIBLE'; occurrence_id: number | null; code: string | null; name: string | null; payee: string | null; cost_centers: string | null; date: string; month?: string;
  amount_h: number; compare_h: number; diff_h: number | null; days?: number; invoice_no?: string; others?: string; accepted?: string | null; periods?: number; pct?: number }

// how a figure moved: the words and whether it went up (more spent is shown red)
export function change(now: number, before: number, sar: (h: number) => string): { text: string; up: boolean } | null {
  const d = now - before;
  if (!d) return null;
  return { text: `${d > 0 ? '+' : '−'}${sar(Math.abs(d))}${before > 0 ? ` (${d > 0 ? '+' : '−'}${Math.abs(Math.round((d * 100) / before))}%)` : ''}`, up: d > 0 };
}
// one breakdown row's name, as the website shows it
export function groupName(dim: string, r: Group, t: Tr, lang: string, month: (ym: string) => string, date: (d: string) => string): string {
  if (dim === 'category') return (lang === 'ar' && r.label_ar ? r.label_ar : r.label) || '';
  if (dim === 'cc') return r.label == null ? t('Not allocated') : r.label;
  if (dim === 'type') return t(r.label === 'FIXED' ? 'Fixed' : r.label === 'VARIABLE' ? 'Variable' : r.label ?? '');
  if (dim === 'month') return month(r.label ?? '');
  if (dim === 'week') return `${date(r.label ?? '')} – ${date(r.to ?? '')}`;
  return r.label ?? '';
}
// why an alert is listed, in words
export function alertWhy(a: Alert, t: Tr, sar: (h: number) => string): string {
  const m = (h: number) => `SAR ${sar(h)}`;
  switch (a.kind) {
    case 'NOT_SETTLED': return `${t('Due')} ${a.days} ${t('day(s) ago.')} ${m(a.diff_h ?? 0)} ${t('is still to pay.')}`;
    case 'MISSING_INVOICE': return `${t('The due date has passed and this period still has no invoice.')} ${t('The usual amount is')} ${m(a.compare_h)}.`;
    case 'REPEATED_INVOICE': return `${t('Invoice number')} ${a.invoice_no} ${t('is also on')} ${a.others}.${a.accepted ? ` ${t('The CFO accepted it:')} ${a.accepted}` : ''}`;
    case 'DIFFERS_FROM_FIXED': return `${t('The invoice is')} ${m(a.amount_h)}${t('; the fixed amount is')} ${m(a.compare_h)}.`;
    case 'SPLIT_MISMATCH': return `${t('The cost-center split adds up to')} ${m(a.compare_h)}${t(', but the amount is')} ${m(a.amount_h)}. ${t('Change the split on the due payment so it adds up.')}`;
    case 'ABOVE_AVERAGE': return `${m(a.amount_h)} ${t('against an average of')} ${m(a.compare_h)} ${t('over the last')} ${a.periods} ${t('invoiced period(s)')} — +${a.pct}%.`;
    default: return `${m(a.amount_h)} ${t('so far this month against an average of')} ${m(a.compare_h)} ${t('in the months before')} — +${a.pct}%.`;
  }
}
// ready-made periods to compare, from today's date in Riyadh: [label, a_from, a_to, b_from, b_to]
export function comparePresets(today: string): [string, string, string, string, string][] {
  const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7)), m = today.slice(0, 7);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const end = (ym: string) => iso(new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)));
  const pm = iso(new Date(Date.UTC(y, mo - 2, 1))).slice(0, 7), ly = `${y - 1}-${m.slice(5)}`;
  return [['This month and the month before', `${m}-01`, end(m), `${pm}-01`, end(pm)], ['This year and last year', `${y}-01-01`, `${y}-12-31`, `${y - 1}-01-01`, `${y - 1}-12-31`],
    ['This month and the same month last year', `${m}-01`, end(m), `${ly}-01`, end(ly)]];
}
// the days of a month laid out in weeks starting on the company's first day (null = outside the month)
export function monthGrid(month: string, weekStart: number): (string | null)[][] {
  const first = new Date(`${month}-01T00:00:00Z`), days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: (first.getUTCDay() - weekStart + 7) % 7 }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const out: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
  return out;
}
// a calendar file (.ics) of the payments still to make, one all-day event each, for the phone's own calendar
export function icsOf(rows: Pick<Occ, 'code' | 'name' | 'payee' | 'due_date' | 'estimated' | 'payable_h' | 'outstanding_h'>[], sar: (h: number) => string, now = new Date()): string {
  const esc = (s: string) => String(s || '').replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n');
  const fold = (line: string) => { const out: string[] = []; let s = line; while (s.length > 70) { out.push(s.slice(0, 70)); s = ` ${s.slice(70)}`; } out.push(s); return out.join('\r\n'); };
  const stamp = `${now.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`, day = (d: string) => d.replace(/-/g, ''), next = (d: string) => new Date(Date.parse(d) + 864e5).toISOString().slice(0, 10);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SpicyMeal ERP//Recurring payments//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const o of rows) lines.push('BEGIN:VEVENT', `UID:${o.code}@spicymeal-wms`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(o.due_date)}`, `DTEND;VALUE=DATE:${day(next(o.due_date))}`,
    fold(`SUMMARY:${esc(`${o.name} — SAR ${sar(o.estimated ? o.payable_h : o.outstanding_h)}${o.estimated ? ' (estimate)' : ''}`)}`), fold(`DESCRIPTION:${esc(`${o.code} · ${o.payee || ''}`)}`), 'TRANSP:TRANSPARENT', 'END:VEVENT');
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

// ── links from the website's addresses to the native screens ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function payRepRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!['ACCOUNTANT', 'CFO', 'ADMIN'].includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  const params = Object.fromEntries(new URLSearchParams(q));
  const to = { '#/pay-dashboard': '/pay/dashboard', '#/pay-reports': '/pay/reports', '#/pay-calendar': '/pay/calendar', '#/pay-alerts': '/pay/alerts' }[path];
  return to ? { pathname: to, params } : null;
}
