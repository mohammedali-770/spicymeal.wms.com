// Customers & Campaigns, native (the website's #/customers: customer insights and WhatsApp campaign levels).
// Administrator and marketing see everything, including contact files and a full number (logged); the CFO sees the same
// screens with masked numbers and no files. The system never sends a message: each level's file is sent from LazyWait.
// Pure functions only, so node can test them without a phone.
import type { NativeRoute } from './orders-core';

export const CRM_SEE = ['ADMIN', 'CFO', 'MARKETING'];
export const crmCanNumbers = (role?: string) => role === 'ADMIN' || role === 'MARKETING';
export type CrmTab = 'overview' | 'campaigns' | 'find' | 'optouts' | 'health';
export const CRM_TABS: [CrmTab, string][] = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['find', 'Find a customer'], ['optouts', 'Opt-outs'], ['health', 'Data health']];
export const CRM_STAGE: Record<string, string> = { new: 'New', active: 'Active', reactivated: 'Came back', reduced: 'Reduced activity', at_risk: 'At risk', lapsed: 'Lapsed' };
export const CRM_CHANNEL: Record<string, string> = { pickup: 'Pickup', own_delivery: 'Own delivery', dine_in: 'Dine-in', delivery_app: 'Delivery apps', unknown: 'Unknown' };
export const CRM_LEVEL: Record<string, string> = { waiting: 'Waiting', next: 'Next', file_ready: 'File ready', sent: 'Sent', measured: 'Measured', done: 'Done', stopped: 'Stopped' };
export const CRM_LEVEL_TONE: Record<string, 'ok' | 'warn' | 'plain' | 'info' | 'bad'> = { waiting: 'plain', next: 'warn', file_ready: 'info', sent: 'info', measured: 'ok', done: 'ok', stopped: 'bad' };
export const CRM_DECISION: [string, string][] = [['next', 'Run the next level'], ['change', 'Change one thing (amount, wording or day) and test it on the next level'], ['stop', 'Stop this campaign']];
export const CRM_DECISION_SHORT: Record<string, string> = { next: 'Run the next level', change: 'Change one thing, test on the next level', stop: 'Stop' };

// Website links that open these screens natively. Marketing's home is this screen.
export function crmRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!CRM_SEE.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  const m = /^#\/customers\/campaign\/(\d+)$/.exec(path);
  if (m) return { pathname: '/crm/campaign/[id]', params: { id: m[1] } };
  if (path === '#/customers' || (path === '#/home' && role === 'MARKETING')) return { pathname: '/crm', params };
  return null;
}

// ── shapes (GET /api/crm/*) ──
export interface CrmOverview { as_of: string | null; note?: string; stages: { stage: string; n: number; revenue: number | null }[]; channels: { channel: string; n: number }[];
  tags: { customers: number; high_spender?: number; frequent?: number; loyal?: number }; coverage: { percent: number | null }; shared_numbers: number; opted_out: number; revenue_note: string }
export interface CrmResult { contacted: { returned: number; size: number; gross: number; net: number; orders: number }; rate1: number | null; available: boolean; rate2: number | null;
  lift: number; low: number; high: number; verdict: 'more' | 'fewer' | string; window: { from: string; to: string }; note?: string | null }
export interface CrmLevel { level: number; status: string; drawn: number; file_rows: number | null; send_day: string | null; released_at?: string | null; code_name?: string;
  result: CrmResult | null; lw_counters?: { delivered: number; failed: number; read: number } | null; lw_campaign_name?: string | null;
  dropped?: { ordered_since: number; opted_out: number; already_released: number; shared: number } | null; decision?: string | null }
export interface CrmCampaignRow { id: number; code: string; version: number; name: string; freeze_day: string; status: string; size: number; levels: CrmLevel[] }
export interface CrmCampaigns { campaigns: CrmCampaignRow[]; presets: { key: string; name: string; offer: string }[]; can_numbers: boolean; complete_through: string | null }
export interface CrmCampaign extends CrmCampaignRow { offer: string | null; discount_code: string | null; template_ar: string | null; template_en: string | null; file_vars: string[]; can_numbers: boolean }
export interface CrmCustomer { id: string; masked: string; opted_out: boolean; shared: boolean; can_reveal: boolean; favourite: { name_en: string; name_ar: string | null } | null;
  profile: { stage: string; visit_days: number; revenue: number; top_channel: string; first_day: string; last_day: string } | null;
  history: { day: string; kind: string; channel: string; total: number }[] }
export interface CrmHealth { lazywait_connected: boolean; keys_set: boolean; complete_through: string | null; orders_not_read: number; days_not_checked: number; problems: number;
  branches: { id: string; name: string }[]; mismatched: { day: string; lw_branch: string; settled: number; lw_settled: number; gross: number; lw_gross: number }[];
  runs: { started_at: string; kind: string; date_from: string | null; date_to: string | null; orders: number; details: number; status: string; note: string | null }[] }

// ── numbers (riyals here, not halalas) ──
const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const crmNum = (n: number | null | undefined) => (n == null ? '—' : `${n < 0 ? '-' : ''}${group(String(Math.round(Math.abs(n))))}`);
export function crmSar(n: number | null | undefined): string {
  if (n == null) return '—';
  const [i, d] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}${group(i)}.${d}`;
}
export const crmPct = (n: number | null | undefined) => (n == null ? '—' : `${Number(n).toFixed(1)}%`);

/** What a campaign is doing now, in the list. */
export function campaignNow(c: { status: string; levels: { level: number; status: string }[] }): [string, Record<string, string | number>?] {
  if (c.status === 'replaced') return ['Replaced by a newer version'];
  if (c.status !== 'active') return ['Stopped'];
  const nx = c.levels.find((l) => ['next', 'file_ready', 'sent', 'measured'].includes(l.status));
  return nx ? ['Level {n}: {s}', { n: nx.level, s: CRM_LEVEL[nx.status] ?? nx.status }] : ['All levels done'];
}
/** The buttons a level offers this person. */
export function levelActions(l: { status: string; released_at?: string | null }, canNumbers: boolean): ('file' | 'again' | 'sent' | 'measure' | 'decide')[] {
  const a: ('file' | 'again' | 'sent' | 'measure' | 'decide')[] = [];
  if (canNumbers && (l.status === 'next' || l.released_at)) a.push(l.released_at ? 'again' : 'file');
  if (canNumbers && l.status === 'file_ready') a.push('sent');
  if (l.status === 'sent' || l.status === 'measured') a.push('measure');
  if (canNumbers && l.status === 'measured') a.push('decide');
  return a;
}
export const liftText = (r: CrmResult) => `${r.lift >= 0 ? '+' : ''}${r.lift.toFixed(1)} (${r.low.toFixed(1)} … ${r.high.toFixed(1)})`;
export const verdictText = (v: string) => (v === 'more' ? 'Clearly more came back' : v === 'fewer' ? 'Fewer came back' : 'Unclear');
/** The file's name from the server's Content-Disposition (filename*=UTF-8''…). */
export function fileNameOf(cd: string | null | undefined, fallback = 'contacts.xlsx'): string {
  const raw = String(cd ?? '').split("''")[1];
  if (!raw) return fallback;
  try { return decodeURIComponent(raw.replace(/;.*$/, '').trim()) || fallback; } catch { return fallback; }
}
/** Opt-out numbers as typed: one per line (commas and semicolons also split); empty lines dropped. */
export const optOutLines = (s: string) => s.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
