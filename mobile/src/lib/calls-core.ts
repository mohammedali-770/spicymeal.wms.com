// Call Centre and Phone Orders in the app (the website's #/calls, #/calls/order and #/phone-orders): who is calling, orders
// taken on the phone, missed calls to ring back, and the branch's own page. No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain';
export type CallTab = 'now' | 'missed' | 'orders' | 'log' | 'results' | 'settings';
export const CALL_TABS: [CallTab, string][] = [['now', 'Now'], ['missed', 'Missed calls'], ['orders', 'Orders'], ['log', 'All calls'], ['results', 'Results'], ['settings', 'Settings']];
/** The tabs of a role: the call centre works, the administrator sees everything, the CFO only the results. */
export const callTabs = (role: string | undefined): [CallTab, string][] =>
  CALL_TABS.filter(([k]) => (role === 'ADMIN' ? true : role === 'CFO' ? k === 'results' : role === 'CALL_CENTER' ? !['results', 'settings'].includes(k) : false));
export const callTab = (v: string | undefined, role: string | undefined): CallTab => { const mine = callTabs(role); return mine.find(([k]) => k === v)?.[0] ?? mine[0]?.[0] ?? 'now'; };

export function callsRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  if (path === '#/phone-orders') return role === 'BRANCH' ? { pathname: '/calls/branch' } : null;
  if (!callTabs(role).length) return null;
  if (path === '#/calls/order') return role === 'CFO' ? null : { pathname: '/calls/order' };
  if (path !== '#/calls') return null;
  const tab = new URLSearchParams(q).get('tab') ?? undefined;
  return { pathname: '/calls', params: tab && callTab(tab, role) === tab ? { tab } : {} };
}

// the same words and colours as the website
export const CALL_STATE: Record<string, [string, Tone]> = { RINGING: ['Ringing', 'warn'], TALKING: ['On the call', 'ok'], ANSWERED: ['Answered', 'ok'], MISSED: ['Missed', 'bad'], NO_ANSWER: ['No answer', 'plain'] };
export const BACK_STATE: Record<string, [string, Tone]> = { OPEN: ['To ring back', 'warn'], DONE: ['Rung back', 'ok'], SPOKE: ['Spoken to since', 'ok'], SKIPPED: ['Not rung back', 'plain'] };
export const ORDER_STATE: Record<string, [string, Tone]> = { NEW: ['Waiting for the branch', 'info'], IN_TILL: ['In the till', 'ok'], REFUSED: ['Branch cannot make it', 'bad'], CANCELLED: ['Cancelled', 'plain'] };
export const ORDER_KIND: Record<string, string> = { PICKUP: 'Pickup', DELIVERY: 'Delivery' };

export interface Call { id: number; direction: 'IN' | 'OUT'; state: string; phone: string | null; customer_name: string | null; line: string | null; ext: string | null; user_name: string | null; branch_name: string | null;
  started_at: string; talk_s: number | null; note: string | null; by_hand?: boolean; back_state: string | null; back_at: string | null; back_by_name: string | null; back_note: string | null; mine?: boolean }
export interface Addon { id: number; name_en: string | null; name_ar: string | null; price_h: number }
export interface OrderLine { menu_item_id: string; price_id: string | null; name_en: string | null; name_ar: string | null; size: string | null; qty: number; unit_h: number; addons: Addon[]; note: string | null }
export interface PhoneOrder { id: number; branch_id: number; branch_name: string; kind: string; phone: string | null; customer_name: string | null; address: string | null; wanted_for: string | null; note: string | null;
  items_h: number; delivery_h: number; total_h: number; status: string; till_no: string | null; reason: string | null; created_by_name: string | null; created_at: string; sent_at: string; lines: OrderLine[] }
export interface Live { ready: boolean; connected: boolean; calls: Call[]; missed: number; calls_today: number; orders_today: number; late_min: number; orders: PhoneOrder[] }
export interface MissedPerson { id: number; times: number; first_at: string; last_at: string; phone: string | null; customer_name: string | null; note: string | null }
export interface MissedCalls { people: MissedPerson[]; done: Call[]; hidden_week: number }
export interface TillOrder { at: string; total_h: number; refunded: boolean; branch_en: string | null; branch_ar: string | null; items: { name: string | null; menu_item_id: string | null; qty: number }[] }
export interface Caller { phone: string; call_id: number | null; note_on_call: boolean; call_note: string | null; name: string | null; note: string | null; shared: boolean; addresses: string[];
  profile: { orders: number; last_day: string | null; favourite: { name_en: string | null; name_ar: string | null } | null } | null; orders: PhoneOrder[]; till: TillOrder[]; calls: Call[] }
export interface Size { price_id: string | null; size: string | null; price_h: number }
export interface MenuItem { menu_item_id: string; name_en: string | null; name_ar: string | null; category_en: string | null; category_ar: string | null; sizes: Size[] }
export interface AddonGroup { id: number; name_en: string | null; name_ar: string | null; min_pick: number; max_pick: number; addons: Addon[] }
export interface PhoneMenu { items: MenuItem[]; addon_groups: AddonGroup[]; item_addons: Record<string, number[]>; branches: { id: number; branch_name: string }[]; delivery_fee_h: number }
export interface CallResults { from: string; to: string; totals: { incoming: number; answered: number; missed: number; still_open: number; back_min: number | null; orders: number; orders_h: number; refused: number; cancelled: number };
  people: { name: string; answered: number; talk_s: number; talk_min: number | null; rung_back: number; orders: number; orders_h: number }[]; branches: { branch_name: string; orders: number; orders_h: number; refused: number; answer_min: number | null }[]; hours: { hour: number; calls: number; missed: number }[] }
export interface Extension { id: number; ext: string; name: string; user_id: number | null; branch_id: number | null; user_name: string | null; branch_name: string | null; active: number | boolean }
export interface CallSettings { delivery_fee_h: number; keys: boolean; phone_system: { secret: boolean; path: string; last_event: string | null }; extensions: Extension[]; users: { id: number; name: string }[]; branches: { id: number; branch_name: string }[] }

/** What one screen hands the next. A customer's number is never put in a web address, so it waits here. */
export const desk: { who: Caller | null; again: OrderLine[] | null; fromTill: boolean } = { who: null, again: null, fromTill: false };
/** A number shown only in part (an older order at the branch) cannot be rung. */
export const canRing = (phone: string | null): phone is string => !!phone && !phone.includes('•');
/** Arabic letters people type in more than one way are read as one, like the website's search. */
export const fold = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0300-\u036f]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');

type Named = { name_en?: string | null; name_ar?: string | null };
export const nameOf = (o: Named, lang: string) => (lang === 'ar' && o.name_ar) || o.name_en || o.name_ar || '';
export const minutesSince = (from: string, to: string | number = Date.now()) => Math.max(0, Math.round((new Date(to).getTime() - Date.parse(from)) / 60e3));
/** A wait in the unit that says it best. */
export function waited(from: string, to?: string | number): [string, { n: number }] {
  const m = minutesSince(from, to);
  return m < 120 ? ['{n} min', { n: m }] : m < 2880 ? ['{n} hours', { n: Math.round(m / 60) }] : ['{n} days', { n: Math.round(m / 1440) }];
}
export const lineText = (l: OrderLine, lang: string) => `${l.qty} × ${nameOf(l, lang)}${l.size ? ` (${l.size})` : ''}${l.addons.length ? ` + ${l.addons.map((a) => nameOf(a, lang)).join(', ')}` : ''}`;

// ── taking an order ──
export interface Draft { key: number; item: MenuItem; size: Size | null; qty: string; addons: Addon[]; note: string }
export const groupsOf = (m: PhoneMenu, i: MenuItem) => (m.item_addons[i.menu_item_id] ?? []).map((id) => m.addon_groups.find((g) => g.id === id)).filter((g): g is AddonGroup => !!g);
export const unitOf = (d: Pick<Draft, 'size' | 'addons'>) => (d.size ? d.size.price_h + d.addons.reduce((a, x) => a + x.price_h, 0) : 0);
export const qtyOf = (d: Pick<Draft, 'qty'>) => { const n = Number(d.qty); return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null; };
/** What is wrong with a line, in the website's words. */
export function draftProblem(m: PhoneMenu, d: Draft): [string, Record<string, string | number>?] | null {
  if (!d.size) return ['Choose the size'];
  if (qtyOf(d) == null) return ['Enter a quantity from 1 to 99'];
  for (const g of groupsOf(m, d.item)) {
    const n = g.addons.filter((a) => d.addons.includes(a)).length;
    if (n < g.min_pick) return ['Choose at least {n} add-ons', { n: g.min_pick }];
    if (g.max_pick && n > g.max_pick) return ['Choose at most {n} add-ons', { n: g.max_pick }];
  }
  return null;
}
/** "Same again": the lines still on the menu, and the names of those that are not. */
export function sameAgain(m: PhoneMenu, lines: Pick<OrderLine, 'menu_item_id' | 'price_id' | 'qty' | 'addons' | 'note' | 'name_en' | 'name_ar'>[], lang: string): { lines: Omit<Draft, 'key'>[]; gone: string[] } {
  const out: Omit<Draft, 'key'>[] = [], gone: string[] = [];
  for (const l of lines) {
    const item = m.items.find((i) => i.menu_item_id === String(l.menu_item_id ?? ''));
    if (!item) { gone.push(nameOf(l, lang)); continue; }
    const size = item.sizes.length === 1 ? item.sizes[0] : item.sizes.find((s) => !!l.price_id && s.price_id === l.price_id) ?? null;
    out.push({ item, size, qty: String(Math.max(1, Math.round(l.qty))), note: l.note ?? '', addons: groupsOf(m, item).flatMap((g) => g.addons).filter((a) => l.addons.some((x) => x.id === a.id)) });
  }
  return { lines: out, gone };
}
export const linesOut = (ds: Draft[]) => ds.map((d) => ({ menu_item_id: d.item.menu_item_id, price_id: d.size?.price_id ?? d.size?.size ?? null, qty: qtyOf(d), addon_ids: d.addons.map((a) => a.id), note: d.note.trim() }));
