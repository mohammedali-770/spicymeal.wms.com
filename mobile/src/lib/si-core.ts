// Sales Intelligence, native (the website's #/sales-intel; CFO, administrator and, since 27 Dec 2026, accountants): shapes, words and small rules.
// The figures come from the shared LazyWait orders store on the server. Missing data shows as —, never as zero.
// Pure functions only, so node can test them without a phone (no value imports from other modules).
import type { NativeRoute } from './orders-core';

export const SI_ROLES = ['CFO', 'ADMIN', 'ACCOUNTANT'];
export type SiTab = 'overview' | 'sales' | 'branches' | 'products' | 'menu_profit' | 'discounts' | 'losses' | 'delivery' | 'customers' | 'orders' | 'payments' | 'alerts' | 'quality';
export const SI_TABS: [SiTab, string][] = [['overview', 'Overview'], ['sales', 'Sales'], ['branches', 'Branches'], ['products', 'Products'], ['menu_profit', 'Menu profit'], ['discounts', 'Discounts'],
  ['losses', 'Losses'], ['delivery', 'Delivery'], ['customers', 'Customers'], ['orders', 'Orders'], ['payments', 'Payments'], ['alerts', 'Alerts'], ['quality', 'Data quality']];
export const SI_PRESETS: [string, string][] = [['p_last_day', 'Last complete day'], ['p_7', 'Last 7 days'], ['p_30', 'Last 30 days'], ['p_mtd', 'Month to date'],
  ['p_last_month', 'Last month'], ['p_90', 'Last 90 days'], ['p_ytd', 'Year to date'], ['p_12m', 'Last 12 months'], ['p_all', 'All history'], ['p_custom', 'Custom dates']];
export const SI_CMP: [string, string][] = [['c_prev', 'The period before'], ['c_yoy', 'Same days last year'], ['c_none', 'No comparison']];
export const SI_GRAN: [string, string][] = [['day', 'By day'], ['week', 'By week'], ['month', 'By month']];
export const SI_GRAN_TABS: SiTab[] = ['sales', 'discounts', 'losses', 'orders'];
export const SI_WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];   // the server's weekday 0 = Monday
export const SI_TRIAGE: [string, string][] = [['open', 'Still open'], ['investigating', 'Investigating'], ['resolved', 'Resolved'], ['dismissed', 'Dismissed']];
export const SI_SEV_TONE: Record<string, 'bad' | 'warn' | 'ok'> = { High: 'bad', Medium: 'warn', Low: 'ok' };
export const SI_STATUS: Record<string, [string, string]> = { PAID: ['Paid', 'A completed sale'], REFUND: ['Refunded', 'Money given back after a sale'],
  VOID_REVERSAL: ['Void reversal', 'A paid order taken back (negative total)'], CANCELLED: ['Cancelled', 'Voided before payment; not a sale'] };
export const SI_TYPES = ['Pickup', 'Delivery', 'Driver-named', 'Unspecified'];
export const SI_TYPE_LABEL: Record<string, string> = { Pickup: 'Pickup and in store', Delivery: 'Delivery (apps and generic)', 'Driver-named': 'Driver-named', Unspecified: 'Unspecified' };

/** The filters kept in the link: period, comparison, grouping and branches. */
export interface SiFilter { preset: string; from: string; to: string; compare: string; gran: string; branches: string }
export const SI_KEEP: (keyof SiFilter)[] = ['preset', 'from', 'to', 'compare', 'gran', 'branches'];
export const emptyFilter = (): SiFilter => ({ preset: '', from: '', to: '', compare: '', gran: '', branches: '' });
export function filterOf(p: Record<string, string | string[] | undefined>): SiFilter {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] ?? '' : v ?? '');
  return { preset: one(p.preset), from: one(p.from), to: one(p.to), compare: one(p.compare), gran: one(p.gran), branches: one(p.branches) };
}
/** Query string for /api/si/<tab>, as the website sends it; custom dates only with the custom preset. */
export function siQs(f: SiFilter, extra: Record<string, string> = {}): string {
  const custom = f.preset === 'p_custom' || (!f.preset && (f.from || f.to));
  const q: Record<string, string> = { preset: f.preset, from: custom ? f.from : '', to: custom ? f.to : '', compare: f.compare, gran: f.gran, branches: f.branches, ...extra };
  return Object.entries(q).filter(([, v]) => v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

// Website links that open Sales Intelligence natively.
export function siRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!SI_ROLES.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  if (path !== '#/sales-intel') return null;
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  return { pathname: '/si', params };
}

// ── shapes (GET /api/si/*) ──
export interface SiBranch { lw_id: string; name_en: string | null; name_ar: string | null; cutoff_hour: number; city: string | null; ignored: number;
  first_biz_date: string | null; last_biz_date: string | null; paid_orders: number; previous_names: { name_en?: string; name_ar?: string }[] }
export interface SiRange { data_from: string | null; data_to: string | null; last_complete_biz_date: string; open_biz_date: string; lagging: boolean }
export interface SiMeta { branches: SiBranch[]; range: SiRange; lazywait_connected: boolean; reconciliation: { branch_days: number; exact: number; from: string | null; to: string | null } }
export interface SiPeriod { preset: string; from: string; to: string; days: number; compare: string; cmp: { from: string; to: string } | null; branches: string[] | null; gran: string; range: SiRange }
export interface Kpi { [k: string]: number | null | undefined; net_h: number; paid_n: number; gross_h: number }
export interface Kpis { cur: Kpi; prev: Kpi | null }
export interface Bucket { key: string; from: string; to: string; days: number; partial: boolean; [k: string]: unknown }
export type SiRow = Record<string, unknown>;

// ── numbers ──
const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export function num(v: number | null | undefined, d = 0): string {
  if (v == null || !Number.isFinite(v)) return '—';
  const neg = v < 0;
  const [i, f] = Math.abs(v).toFixed(d).split('.');
  return `${neg ? '-' : ''}${group(i)}${f ? `.${f}` : ''}`;
}
/** Halalas as SAR: two decimals below SAR 1,000, whole riyals above (the website's siSarT). */
export const money = (h: number | null | undefined) => (h == null ? '—' : num(h / 100, Math.abs(h) >= 100000 ? 0 : 2));
export const pct = (x: number | null | undefined, d = 1) => (x == null || !Number.isFinite(x) ? '—' : `${num(x * 100, d)}%`);
export const mins = (v: number | null | undefined) => num(v, 1);

/** A change against the comparison: % of the earlier figure, or points (pp) for rates. invert = a rise is bad. */
export function delta(cur: number | null | undefined, prev: number | null | undefined, { pp = false, invert = false } = {}): { text: string; tone: 'ok' | 'bad' | 'plain' } | null {
  if (cur == null || prev == null) return null;
  const d = pp ? (cur - prev) * 100 : prev ? ((cur - prev) / Math.abs(prev)) * 100 : null;
  if (d == null || !Number.isFinite(d)) return null;
  const flat = Math.abs(d) < 0.05;
  return { text: `${d > 0 ? '+' : ''}${num(d, 1)}${pp ? ' pp' : '%'}`, tone: flat ? 'plain' : (d > 0) !== invert ? 'ok' : 'bad' };
}

/** Names exactly as recorded: a space at either end shows as ␣, a doubled space inside as ⎵ (never trimmed or merged). */
export function exactName(s: string | null | undefined): string {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(String(s ?? ''));
  if (!m) return '';
  return `${'␣'.repeat(m[1].length)}${m[2].replace(/ {2,}/g, (x) => '⎵'.repeat(x.length))}${'␣'.repeat(m[3].length)}`;
}

// ── branches ──
export const branchName = (meta: SiMeta | undefined, id: string | null | undefined, lang: string) => {
  const b = meta?.branches.find((x) => x.lw_id === id);
  return (lang === 'ar' && b?.name_ar) || b?.name_en || id || '';
};
export const liveBranches = (meta: SiMeta | undefined) => (meta?.branches ?? []).filter((b) => !b.ignored);
export const branchList = (v: string) => v.split(',').map((s) => s.trim()).filter(Boolean);
export function toggleBranch(v: string, id: string): string {
  const s = new Set(branchList(v));
  if (s.has(id)) s.delete(id); else s.add(id);
  return [...s].join(',');
}

// ── dates ──
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MON_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export function day(d: string | null | undefined, lang = 'en'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d ?? '');
  return m ? `${Number(m[3])} ${(lang === 'ar' ? MON_AR : MON)[Number(m[2]) - 1]} ${m[1]}` : '—';
}
export function month(ym: string, lang = 'en', short = false): string {
  const m = /^(\d{4})-(\d{2})/.exec(ym);
  if (!m) return ym;
  const n = (lang === 'ar' ? MON_AR : MON)[Number(m[2]) - 1];
  return short ? `${n} ${m[1].slice(2)}` : `${n} ${m[1]}`;
}
export const range = (a: string, b: string, lang = 'en') => (a === b ? day(a, lang) : `${day(a, lang)} – ${day(b, lang)}`);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** Short and full labels of a trend bucket (day, Sunday-to-Saturday week, or month). */
export function bucketLabel(b: { key: string; from: string; to: string }, gran: string, lang = 'en'): { short: string; full: string } {
  if (gran === 'month' || b.key.length === 7) return { short: month(b.key, lang, true), full: month(b.key, lang) };
  if (gran === 'week') return { short: b.from.slice(8), full: range(b.from, b.to, lang) };
  return { short: b.key.slice(8), full: day(b.key, lang) };
}
export const granOf = (rows: { key: string; from: string; to: string }[]) => (rows.length && rows[0].from !== rows[0].to ? (rows[0].key.length === 7 ? 'month' : 'week') : 'day');

// ── charts ──
/** Bar heights 0..1 against the largest value in any series (nulls stay null: missing, not zero). */
export function scale(series: (number | null)[][]): (number | null)[][] {
  let m = 0;
  for (const s of series) for (const v of s) if (v != null && v > m) m = v;
  return series.map((s) => s.map((v) => (v == null ? null : m ? Math.max(0, v) / m : 0)));
}
/** A heat cell's strength 0..1 against the largest cell (or a given max). */
export function heat(vals: (number | null)[][], max?: number): (number | null)[][] {
  let m = max ?? 0;
  if (max == null) for (const r of vals) for (const v of r) if (v != null && v > m) m = v;
  return vals.map((r) => r.map((v) => (v == null ? null : m ? Math.min(1, v / m) : 0)));
}
/** Hours in business-day order: the cut-off hour first. */
export const hoursFrom = (cut: number) => Array.from({ length: 24 }, (_, i) => (cut + i) % 24);
export interface HourGrid { from: string; to: string; weekday_days: number[]; cells: { weekday: number; hour: number; n: number; avg_n: number | null }[] }
/** Average paid orders per weekday × hour; a weekday that never occurred is missing, an hour with no orders is 0. */
export function hourGrid(h: HourGrid, cut: number): { hours: number[]; vals: (number | null)[][] } {
  const hours = hoursFrom(cut);
  const cell = new Map(h.cells.map((c) => [`${c.weekday}:${c.hour}`, c]));
  return { hours, vals: SI_WD.map((_, wd) => hours.map((hr) => { const c = cell.get(`${wd}:${hr}`); return c ? c.avg_n : h.weekday_days[wd] ? 0 : null; })) };
}

// ── sales: the channel share table (groups with their delivery apps under them) ──
export interface ShareGroup { channel: string; level: 'group'; n: number; v: number; share_v: number | null; share_n: number | null; apps: { channel: string; level: 'app'; n: number; v: number; share_v: number | null; share_n: number | null }[] }
export interface ChannelShare { cur: { groups: ShareGroup[] }; prev: { groups: ShareGroup[] } | null }
export function shareRows(cs: ChannelShare) {
  const prev = new Map<string, number | null>((cs.prev?.groups ?? []).flatMap((g) => [[`g:${g.channel}`, g.share_v] as [string, number | null], ...g.apps.map((a) => [`a:${a.channel}`, a.share_v] as [string, number | null])]));
  return [...cs.cur.groups].sort((a, b) => b.v - a.v).flatMap((g) => [{ ...g, key: `g:${g.channel}` }, ...g.apps.map((a) => ({ ...a, key: `a:${a.channel}` }))])
    .map((r) => ({ ...r, prev_share: prev.has(r.key) ? prev.get(r.key) ?? null : null }));
}

// ── customers: retention by first-order month ──
export const addMonths = (m: string, n: number) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export function retention(cohorts: { fm: string; m: string; n: number }[], last: string): { months: string[]; vals: (number | null)[][] } {
  const months = [...new Set(cohorts.map((c) => c.fm))].sort().slice(-12);
  const ch = new Map(cohorts.map((c) => [`${c.fm}|${c.m}`, c.n]));
  return { months, vals: months.map((fm) => Array.from({ length: 12 }, (_, i) => {
    const m = addMonths(fm, i);
    if (m > last) return null;
    const base = ch.get(`${fm}|${fm}`);
    return base ? (ch.get(`${fm}|${m}`) || 0) / base : null;
  })) };
}

// ── payments ──
export const PAY_KEYS: [string, string][] = [['pay_cash_h', 'Cash'], ['pay_card_h', 'Card / terminal'], ['pay_online_h', 'Online, paid ahead'], ['pay_coupon_h', 'Coupons']];
export function payShare(k: Kpi, key: string): number | null {
  const tot = PAY_KEYS.reduce((s, [x]) => s + (Number(k[x]) || 0), 0);
  return tot ? (Number(k[key]) || 0) / tot : null;
}

// ── alerts ──
export interface SiAlert { alert_key: string; rule: string; lw_branch: string | null; category: string; severity: string; period_from: string; period_to: string; baseline: string;
  title_en: string; title_ar: string | null; observed?: { value: number | null; unit?: string }; expected?: { value: number | null; range?: [number, number]; n_obs?: number };
  variance?: { abs: number | null; pct: number | null; z: number | null }; facts: string[]; hypotheses: string[]; recommended: string[];
  first_detected_at: string; detected_at: string; triage: { status: string; note: string | null; by: string | null; at: string | null };
  history?: { at: string; by: string | null; status: string; note: string | null }[] }
export interface SiAlerts { target_biz_date: string | null; generated_at: string | null; alerts: SiAlert[]; categories?: string[]; counts?: Record<string, number>;
  backtest?: { date: string; High?: number; Medium?: number; Low?: number }[] }
export const triageLabel = (s: string) => (SI_TRIAGE.find(([k]) => k === s) ?? [s, s])[1];
/** Plain figure of an alert: two decimals for small numbers, whole above 100. */
export const alertNum = (x: number | null | undefined) => (x == null ? '—' : num(x, Math.abs(x) < 100 ? 2 : 0));

// ── CSV (UTF-8 with a BOM, raw numbers: SAR with 2 decimals, rates as fractions) ──
export type CsvCol = [string, (r: SiRow) => string | number | null | undefined];
export const csvSar = (h: unknown) => (h == null ? '' : (Number(h) / 100).toFixed(2));
export const csvRate = (x: unknown) => (x == null ? '' : +Number(x).toFixed(6));
export function siCsv(cols: CsvCol[], rows: SiRow[], tr: (p: string) => string = (p) => p): string {
  const cell = (v: string | number | null | undefined) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + [cols.map(([h]) => cell(tr(h))).join(','), ...rows.map((r) => cols.map(([, f]) => cell(f(r))).join(','))].join('\r\n');
}
export const fileStem = (name: string, p?: { from: string; to: string } | null) => `${name}${p ? `_${p.from}_${p.to}` : ''}`.replace(/[^A-Za-z0-9_.-]+/g, '_');

// ── Menu profit ──
export type MpGroup = 'BOTH' | 'PROFITABLE' | 'POPULAR' | 'NEITHER';
interface MpItem extends SiRow { menu_item_id: string | null; size_key: string | null; name: string | null; name_ar: string | null; size: string | null; category_en: string | null; category_ar: string | null; portions: number; sales_h: number }
export interface MpRow extends MpItem { group: MpGroup | null; cost_h: number; commission_h: number | null; profit_h: number; unit_price_h: number; unit_cost_h: number; unit_commission_h: number | null; unit_profit_h: number; cost_share: number | null; margin: number | null }
export interface MpLeft extends MpItem { reason: 'NO_RECIPE' | 'NO_COST' | 'NOT_ON_MENU'; uncosted: { item_code: string; item_name: string; item_name_ar: string | null }[] }
export interface MenuProfit {
  period: SiPeriod; coverage: { paid: number; with_items: number }; all_sales_h: number; sales_share: number | null;
  total: { items: number; portions: number; sales_h: number; cost_h: number; commission_h: number | null; profit_h: number; cost_share: number | null; margin: number | null };
  groups: { group: MpGroup; items: number; profit_h: number }[];
  commission: { rate: number | null; from: 'INVOICES' | 'DEAL' | null; month_from: string | null; month_to: string | null };
  rows: MpRow[]; left: MpLeft[];
}
/** The four groups in the map's order: key, name, what to do. */
export const MP_GROUPS: [MpGroup, string, string][] = [
  ['BOTH', 'Popular and profitable', 'Keep it as it is, and never run out of it.'],
  ['PROFITABLE', 'Profitable, sells little', 'Show it more: photos, offers, a better place on the menu.'],
  ['POPULAR', 'Popular, low profit', 'Raise the price a little, or lower what its ingredients cost.'],
  ['NEITHER', 'Sells little, low profit', 'Change it, or take it off the menu.']];
export const MP_LEFT = { NO_RECIPE: 'No recipe', NO_COST: 'A stock item has no cost price', NOT_ON_MENU: 'Not found on the till’s menu' };
export const mpName = (x: { name: string | null; name_ar: string | null; size: string | null }, lang: string) => ((lang === 'ar' && x.name_ar) || x.name || '—') + (x.size ? ` (${x.size})` : '');
