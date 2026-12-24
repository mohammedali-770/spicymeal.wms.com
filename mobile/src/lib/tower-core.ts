// Delivery Control Tower in the app (the website's #/tower, CFO and administrator): the customer deliveries still open
// across the branches (LazyWait), our trucks from the warehouse and the factory (the orders module), and how long
// deliveries took. No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

export const CT_ROLES = ['ADMIN', 'CFO'];
export const CT_TABS: [CtTab, string][] = [['live', 'Now'], ['trucks', 'Trucks'], ['results', 'Results']];
export type CtTab = 'live' | 'trucks' | 'results';
export const ctTab = (v: string | undefined): CtTab => (CT_TABS.some(([k]) => k === v) ? (v as CtTab) : 'live');

export function towerRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  if (path !== '#/tower' || !CT_ROLES.includes(role ?? '')) return null;
  const p = new URLSearchParams(q), tab = p.get('tab') ?? undefined, branch = p.get('branch') ?? '';
  const params: Record<string, string> = {};
  if (tab && ctTab(tab) === tab) params.tab = tab;
  if (branch) params.branch = branch;
  return { pathname: '/reports/tower', params };
}

type Tone = 'ok' | 'bad' | 'plain' | 'gold';
export type CtLevel = 'late' | 'watch' | 'ok' | null;
export type Names = Record<string, { name_en: string | null; name_ar: string | null; ignored?: boolean }>;
export interface CtSettings { own_watch: number; own_late: number; locate_watch: number; locate_late: number; truck_watch: number; truck_late: number }
export interface CtNote { action: string; note: string | null; created_at: string; by_name: string }
export interface CtOrder { order_ref: string; order_number: string | null; lw_branch: string; created_at: string; fleet: 'OWN' | 'LOCATE'; channel: string; driver: string | null;
  total_h: number; paid: number; prepaid: number; stage: string; minutes: number; level: CtLevel; handled: CtNote | null }
export interface CtBranch { lw_branch: string; open: number; watch: number; late: number; own_open: number; oldest: number | null; unsettled_h: number; today: number; done: number; drivers: number | null }
export interface CtLive { now: string; as_of: string | null; stale: boolean; reading: boolean; error: string | null; connected: boolean; settings: CtSettings; names: Names;
  total: { open: number; watch: number; late: number; unhandled: number; unsettled_h: number; no_end: number; today: number; done: number }; branches: CtBranch[]; orders: CtOrder[];
  fleet: { at: string; drivers: number; assigned: number | null } | null }
export interface CtPart { section: string; driver_id: number | null; driver_name: string | null; sequence: number | null; loaded_at: string | null; delivered_at: string | null }
export interface CtStop { order_id: number; order_date: string; branch_name: string; source_code: string; source_name: string; status: string; items: number; parts: CtPart[];
  stage: 'NO_CAR' | 'TO_LOAD' | 'ON_THE_WAY' | 'DELIVERED' | 'RECEIVED'; since: string | null; minutes: number | null; level: CtLevel; cars: string[]; old: boolean }
export interface CtCar { driver_name: string | null; to_load: number; on_road: number; late: number; done: number; oldest: number | null }
export interface CtTrucks { now: string; today: string; settings: CtSettings; stops: CtStop[]; done: CtStop[]; cars: CtCar[];
  total: { open: number; on_road: number; late: number; watch: number; to_load: number; old: number; done: number } }
export interface CtSide { timed: number; late: number; on_time: number | null; median: number | null; slow: number | null }
export interface CtGroup { orders: number; cancelled: number; no_end: number; never_closed: number; own: CtSide; locate: CtSide }
export interface CtResults { from: string; to: string; settings: CtSettings; names: Names; total: CtGroup; branches: (CtGroup & { lw_branch: string })[]; hours: (CtGroup & { hour: number })[] }

// the same words and colours as the website
export const CT_WHO: Record<string, string> = { OWN: 'Our driver', LOCATE: 'Locate driver' };
export const CT_FROM: Record<string, string> = { CALL: 'Call centre', APP: 'Our app', TILL: 'Till', LOCATE: 'Locate app' };
export const CT_STAGE: Record<string, [string, Tone]> = { RECEIVED: ['Confirmed', 'plain'], READY: ['Ready', 'gold'], ON_WAY: ['On the way', 'ok'] };
export const CT_DID: Record<string, string> = { BRANCH: 'Called the branch', DRIVER: 'Called the driver', CUSTOMER: 'Called the customer', LOCATE: 'Contacted Locate', OTHER: 'Other' };
export const CT_TRUCK: Record<string, [string, Tone]> = { NO_CAR: ['No car yet', 'bad'], TO_LOAD: ['To load', 'gold'], ON_THE_WAY: ['On the way', 'ok'], DELIVERED: ['Delivered', 'ok'], RECEIVED: ['Received', 'ok'] };
export const CT_LEVEL: Record<string, [string, Tone]> = { late: ['Late', 'bad'], watch: ['Watch', 'gold'], ok: ['On time', 'ok'] };

/** The actions that fit an order: Locate's orders have no driver of ours to call, ours have no Locate to contact. */
export const ctActions = (fleet: string): { value: string; label: string }[] =>
  Object.entries(CT_DID).filter(([k]) => (fleet === 'LOCATE' ? k !== 'DRIVER' : k !== 'LOCATE')).map(([value, label]) => ({ value, label }));
/** The branch name in the reader's language. */
export const ctBranch = (names: Names | undefined, id: string, lang: string) => { const b = names?.[id]; return (lang === 'ar' && b?.name_ar) || b?.name_en || id; };
export const ctBranchChoices = (names: Names | undefined, lang: string) => Object.entries(names ?? {}).filter(([, b]) => !b.ignored)
  .sort((a, b) => String(a[1].name_en).localeCompare(String(b[1].name_en))).map(([id]) => ({ value: id, label: ctBranch(names, id, lang) }));
export const ctMoney = (h: number) => (h / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const ctPct = (v: number | null | undefined) => (v == null ? '—' : `${(v * 100).toFixed(1)}%`);
export const ctNum = (v: number | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('en-US'));
/** Riyadh clock time of a moment, as the website shows it. */
export const ctClock = (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? new Date(Date.parse(iso) + 3 * 3600e3).toISOString().slice(11, 16) : '—');
/** The orders that need attention (late and watch) and the rest, after the branch filter. */
export function ctSplit(orders: CtOrder[], branch: string): { attention: CtOrder[]; rest: CtOrder[] } {
  const mine = branch ? orders.filter((o) => o.lw_branch === branch) : orders;
  return { attention: mine.filter((o) => o.level === 'late' || o.level === 'watch'), rest: mine.filter((o) => o.level !== 'late' && o.level !== 'watch') };
}
/** What the time-limits form sends: whole minutes, each pair checked as the server checks it. */
export function ctLimitsBody(v: Record<string, string>): CtSettings {
  const n = (k: keyof CtSettings) => Number(v[k]);
  const s = { own_watch: n('own_watch'), own_late: n('own_late'), locate_watch: n('locate_watch'), locate_late: n('locate_late'), truck_watch: n('truck_watch'), truck_late: n('truck_late') };
  for (const x of Object.values(s)) if (!Number.isInteger(x) || x < 5 || x > 480) throw new Error('Minutes must be a whole number between 5 and 480');
  if (s.own_watch >= s.own_late || s.locate_watch >= s.locate_late || s.truck_watch >= s.truck_late) throw new Error('“Watch” must be shorter than “late”');
  return s;
}
/** The note form's body. */
export const ctNoteBody = (v: Record<string, string>) => ({ action: v.action ?? '', note: (v.note ?? '').trim() });
/** Default dates of the results: the last 7 days, as on the website. */
export function ctDefaultRange(today: string): [string, string] {
  const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 6);
  return [d.toISOString().slice(0, 10), today];
}
