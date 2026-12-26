// Customers & Campaigns, native (the website's #/customers: customer insights and WhatsApp campaign levels).
// Administrator and marketing see everything, including contact files and a full number (logged); the CFO sees the same
// screens with masked numbers and no files. A level goes out when a person presses Send, once the administrator switched
// sending from the ERP on; otherwise as a file sent from LazyWait.
// Pure functions only, so node can test them without a phone.
import type { NativeRoute } from './orders-core';

export const CRM_SEE = ['ADMIN', 'CFO', 'MARKETING'];
export const crmCanNumbers = (role?: string) => role === 'ADMIN' || role === 'MARKETING';
export type CrmTab = 'overview' | 'campaigns' | 'find' | 'optouts' | 'health';
export const CRM_TABS: [CrmTab, string][] = [['overview', 'Overview'], ['campaigns', 'Campaigns'], ['find', 'Find a customer'], ['optouts', 'Opt-outs'], ['health', 'Data health']];
export const CRM_STAGE: Record<string, string> = { new: 'New', active: 'Active', reactivated: 'Came back', reduced: 'Reduced activity', at_risk: 'At risk', lapsed: 'Lapsed' };
export const CRM_CHANNEL: Record<string, string> = { pickup: 'Pickup', own_delivery: 'Own delivery', dine_in: 'Dine-in', delivery_app: 'Delivery apps', unknown: 'Unknown' };
export const CRM_LEVEL: Record<string, string> = { waiting: 'Waiting', next: 'Next', file_ready: 'File ready', sending: 'Being sent', sent: 'Sent', measured: 'Measured', done: 'Done', stopped: 'Stopped' };
export const CRM_LEVEL_TONE: Record<string, 'ok' | 'warn' | 'plain' | 'info' | 'bad'> = { waiting: 'plain', next: 'warn', file_ready: 'info', sending: 'info', sent: 'info', measured: 'ok', done: 'ok', stopped: 'bad' };
/** Why a campaign message did not go out, or did not arrive (the website's CRM_WHY). */
export const CRM_WHY: Record<string, string> = { no_whatsapp: 'No WhatsApp on this number', meta_limit: 'WhatsApp held it back: this customer gets many offers', stopped: 'Switched offers off in WhatsApp',
  opted_out: 'Opted out before their turn', cancelled: 'Stopped before their turn', unsure: 'No answer from WhatsApp, so it was not sent again', busy: 'WhatsApp was busy', template: 'WhatsApp refused the message template',
  billing: 'Payment problem in the WhatsApp account', quality: 'Too many customers blocked or reported this number', access: 'WhatsApp refused the company’s number or its key', other: 'Another reason' };
/** What to do when WhatsApp refused everybody and the level was paused. */
export const CRM_FIX: Record<string, string> = {
  template: 'WhatsApp refused the message template. Check in Meta that it is approved, change it here if needed and send yourself a test. Then continue.', billing: 'WhatsApp needs a payment method. Fix it in the Meta account, then continue.',
  quality: 'Too many customers blocked or reported this number, so WhatsApp limited it. Wait some days before you continue.', access: 'WhatsApp refused the company’s number or its key. The administrator checks the connection, then continue.' };
export const CRM_LANG: Record<string, string> = { ar: 'Arabic', en: 'English', en_US: 'English (US)' };
export const CRM_HOURS = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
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
export interface CrmSending { on: boolean; daily: number; from: string; to: string; ready: boolean; missing: string[]; used: number; in_line: number; can_change: boolean }
export interface CrmSend { state: 'sending' | 'paused' | 'done'; pause_reason: string | null; next_day: string | null; full: boolean; waiting: number; sent: number; delivered: number; read: number; replied: number; failed: number; skipped: number; reasons: { reason: string; n: number }[] }
export interface CrmLevel { send?: CrmSend | null; sending?: string | null; level: number; status: string; drawn: number; file_rows: number | null; send_day: string | null; released_at?: string | null; code_name?: string;
  result: CrmResult | null; lw_counters?: { delivered: number; failed: number; read: number } | null; lw_campaign_name?: string | null;
  dropped?: { ordered_since: number; opted_out: number; already_released: number; shared: number } | null; decision?: string | null }
export interface CrmCampaignRow { id: number; code: string; version: number; name: string; freeze_day: string; status: string; size: number; levels: CrmLevel[] }
export interface CrmCampaigns { campaigns: CrmCampaignRow[]; presets: { key: string; name: string; offer: string }[]; can_numbers: boolean; complete_through: string | null; sending: CrmSending; come_back: CrmBack }
export interface CrmBackMessage { key: string; name: string; state: 'on' | 'off' | 'paused'; pause_reason: string | null; days: number | null; max_away: number; daily: number; needs_code: boolean; places: string[]; discount_code: string | null; next_day?: string | null; full?: boolean;
  text_ar: string | null; text_en: string | null; message: { template: string; lang: string; tested_at: string | null } | null; sent: number; waiting: number; reasons: { reason: string; n: number }[];
  result: { messaged: { n: number; back: number }; left_out: { n: number; back: number }; rate: number; rate_left_out: number | null; verdict: string | null } | null }
export interface CrmBack { messages: CrmBackMessage[]; fresh: boolean; can_edit: boolean; can_switch: boolean }
export interface CrmCampaign extends CrmCampaignRow { offer: string | null; discount_code: string | null; template_ar: string | null; template_en: string | null; file_vars: string[]; can_numbers: boolean;
  sending: CrmSending; message: { template: string; lang: string; tested_at: string | null } | null }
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
export function campaignNow(c: { status: string; levels: { level: number; status: string; sending?: string | null }[] }): [string, Record<string, string | number>?] {
  if (c.status === 'replaced') return ['Replaced by a newer version'];
  if (c.status !== 'active') return ['Stopped'];
  const nx = c.levels.find((l) => ['next', 'file_ready', 'sending', 'sent', 'measured'].includes(l.status));
  return nx ? ['Level {n}: {s}', { n: nx.level, s: nx.sending === 'paused' ? 'Sending paused' : CRM_LEVEL[nx.status] ?? nx.status }] : ['All levels done'];
}
/** The buttons a level offers this person. */
export type LevelAction = 'stop' | 'pause' | 'continue' | 'file' | 'again' | 'send' | 'sent' | 'measure' | 'decide';
export function levelActions(l: { status: string; released_at?: string | null; send?: { state: string } | null }, canNumbers: boolean, erp = false): LevelAction[] {
  const a: LevelAction[] = [];
  if (canNumbers && l.send && l.send.state !== 'done') a.push('stop', l.send.state === 'paused' ? 'continue' : 'pause');
  if (canNumbers && !l.send && (l.status === 'next' || l.released_at)) a.push(l.released_at ? 'again' : 'file');
  if (canNumbers && l.status === 'file_ready') a.push('sent');
  if (canNumbers && erp && !l.send && (l.status === 'next' || l.status === 'file_ready')) a.push('send');
  if (l.status === 'sent' || l.status === 'measured') a.push('measure');
  if (canNumbers && l.status === 'measured') a.push('decide');
  return a;
}
/** Come-back messages: who gets one, and the buttons it offers this person (the last one is the main one). */
export function backWho(x: Pick<CrmBackMessage, 'key' | 'days' | 'max_away'>): [string, Record<string, number>] {
  return x.key === 'second_visit' ? ['Came once for pickup, {a} to {b} days ago', { a: x.days ?? 0, b: x.max_away }]
    : [x.key === 'third_visit' ? 'Came twice, mostly for pickup, then less than usual. Last visit at most {n} days ago' : 'Came 3 times or more, then stayed away. Last visit at most {n} days ago', { n: x.max_away }];
}
export type BackAction = 'see' | 'off' | 'edit' | 'test' | 'on' | 'continue';
export function backActions(x: Pick<CrmBackMessage, 'state' | 'message'>, b: Pick<CrmBack, 'can_edit' | 'can_switch'>, ready: boolean): BackAction[] {
  if (!b.can_edit) return x.message ? ['see'] : [];
  const a: BackAction[] = x.state === 'off' ? ['edit'] : x.state === 'on' ? ['see', 'off'] : ['off', 'edit'];
  if (x.state === 'on' || !x.message || !ready) return a;
  a.push('test');
  if (x.message.tested_at && x.state === 'paused') a.push('continue');
  if (x.message.tested_at && x.state === 'off' && b.can_switch) a.push('on');
  return a;
}
/** The day a level went out: not before its first message really left. */
export const sentDay = (l: Pick<CrmLevel, 'send_day' | 'send'>) => (l.send_day && (!l.send || l.send.state === 'done' || l.send.sent + l.send.failed > 0) ? l.send_day : null);
/** Server refusals that end in a detail (": …"): the sentence is translated, the detail stays as it is. */
export function crmSay(t: (s: string) => string, msg: string): string {
  const m = /^(WhatsApp is not ready for campaigns yet\. Missing on the server|The message needs exactly these places to fill|The test did not go out\. WhatsApp answered): (.+)$/s.exec(msg);
  return m ? `${t(m[1])}: ${m[2]}` : t(msg);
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
