// Scheduled Reports in the app (the website's #/report-mail, CFO and administrator): the reports the ERP emails by itself as
// Excel files, what was sent, and the address each person gets them at. No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

export const RM_ROLES = ['ADMIN', 'CFO'];
export type RmTab = 'schedules' | 'sent' | 'addresses';
export const RM_TABS: [RmTab, string][] = [['schedules', 'Email schedules'], ['sent', 'Sent'], ['addresses', 'Email addresses']];
export const rmTab = (v: string | undefined): RmTab => (RM_TABS.some(([k]) => k === v) ? (v as RmTab) : 'schedules');

export function reportMailRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  if (path !== '#/report-mail' || !RM_ROLES.includes(role ?? '')) return null;
  const p = new URLSearchParams(q), tab = p.get('tab') ?? undefined;
  return { pathname: '/reports/mail', params: tab && rmTab(tab) === tab ? { tab } : {} };
}

type Tone = 'ok' | 'bad' | 'plain';
type Every = 'DAY' | 'WEEK' | 'MONTH';
export interface RmReport { id: string; name_en: string; name_ar: string; usual: string; periods: string[]; people: number[] }
export interface RmPerson { id: number; name: string; role: string; email: string | null; typed: boolean }
export interface RmSchedule { id: number; report: string; period: string; lang: 'en' | 'ar'; every: Every; weekday: number | null; month_day: number | null; hour: number; active: boolean; next_at: string | null;
  created_by_name: string; people: { id: number; name: string; blocked: string | null }[] }
export interface RmSend { id: number; schedule_id: number; due_at: string; done_at: string | null; status: string; reason: string | null; email: string | null; report: string; name: string }
export interface RmBox { id: number; label: string; email: string }
export interface RmOverview { can: { admin: boolean }; mailbox: RmBox | null; me: { email: string | null }; mailboxes: RmBox[]; reports: RmReport[]; periods: { id: string; en: string; ar: string }[];
  people: RmPerson[]; schedules: RmSchedule[]; sends: RmSend[] }

// the same words and colours as the website
export const RM_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const RM_EVERY: [Every, string][] = [['DAY', 'Every day'], ['WEEK', 'Every week'], ['MONTH', 'Every month']];
export const RM_STATUS: Record<string, [string, Tone]> = { SENT: ['Sent', 'ok'], QUEUED: ['Waiting', 'plain'], SENDING: ['Waiting', 'plain'], SKIPPED: ['Skipped', 'plain'], FAILED: ['Failed', 'bad'] };
export const RM_WHY: Record<string, string> = { LEFT: 'No longer uses the ERP', NOT_ALLOWED: 'May not get this report', NO_ADDRESS: 'No email address', PAUSED: 'The schedule was paused, changed or removed', WAITING_SALES: 'Waiting for the last day of sales to arrive', STOPPED: 'Sending stopped before it was confirmed, so it may have arrived' };

export const rmHour = (h: number) => `${String(h).padStart(2, '0')}:00`;
export const rmReportName = (d: Pick<RmOverview, 'reports'>, id: string, lang: string) => { const r = d.reports.find((x) => x.id === id); return r ? (lang === 'ar' ? r.name_ar : r.name_en) : id; };
export const rmPeriodName = (d: Pick<RmOverview, 'periods'>, id: string, lang: string) => { const p = d.periods.find((x) => x.id === id); return p ? (lang === 'ar' ? p.ar : p.en) : id; };
/** "Every Sunday at 08:00", in the reader's language. */
export function rmWhen(s: Pick<RmSchedule, 'every' | 'weekday' | 'month_day' | 'hour'>, t: (k: string, v?: Record<string, string | number>) => string): string {
  const hour = rmHour(s.hour);
  if (s.every === 'DAY') return t('Every day at {hour}', { hour });
  if (s.every === 'WEEK') return t('Every {day} at {hour}', { day: t(RM_DAYS[s.weekday ?? 0]), hour });
  return t('On day {n} of each month at {hour}', { n: s.month_day ?? 1, hour });
}

/** What the schedule form holds; every field is text until it is sent. */
export interface RmForm { report: string; period: string; every: Every; weekday: string; month_day: string; hour: string; lang: string; people: number[] }
export function rmForm(d: Pick<RmOverview, 'reports'>, s: RmSchedule | null, lang: string): RmForm {
  if (s) return { report: s.report, period: s.period, every: s.every, weekday: String(s.weekday ?? 0), month_day: String(s.month_day ?? 1), hour: String(s.hour), lang: s.lang, people: s.people.map((p) => p.id) };
  const r = d.reports[0];
  return { report: r?.id ?? '', period: r?.usual ?? '', every: 'WEEK', weekday: '0', month_day: '1', hour: '8', lang: lang === 'ar' ? 'ar' : 'en', people: [] };
}
/** Another report: the days it covers go back to that report's usual ones. The people stay ticked; those it is not for are hidden and not sent. */
export function rmPickReport(d: Pick<RmOverview, 'reports'>, f: RmForm, id: string): RmForm {
  const r = d.reports.find((x) => x.id === id);
  return r ? { ...f, report: id, period: r.usual } : f;
}
/** The people one report may go to, in the server's order (by name). */
export function rmPeople(d: Pick<RmOverview, 'reports' | 'people'>, report: string, find = ''): RmPerson[] {
  const ids = new Set(d.reports.find((x) => x.id === report)?.people ?? []), q = find.trim().toLowerCase();
  return d.people.filter((p) => ids.has(p.id) && (!q || `${p.name} ${p.email ?? ''}`.toLowerCase().includes(q)));
}
/** Whoever was on the schedule already, while its report stays the same: they keep their place until unticked, even with no address right now. */
export const rmWas = (s: RmSchedule | null, report: string) => (s && s.report === report ? s.people : []);
/** What the form sends: people who may get the report and have an address, and whoever was on it already. */
export function rmBody(d: Pick<RmOverview, 'reports' | 'people'>, f: RmForm, s: RmSchedule | null = null) {
  const ok = new Set([...rmPeople(d, f.report).filter((p) => p.email), ...rmWas(s, f.report)].map((p) => p.id));
  return { report: f.report, period: f.period, every: f.every, weekday: f.weekday, month_day: f.month_day, hour: f.hour, lang: f.lang, people: f.people.filter((id) => ok.has(id)) };
}
