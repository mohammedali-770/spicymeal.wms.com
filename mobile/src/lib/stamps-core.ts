// Loyalty Cards in the app (the website's #/loyalty-cards): a branch gives stamps and rewards; marketing and the administrator
// see the results, set the rules and correct a card. No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

export const LC_OFFICE = ['ADMIN', 'MARKETING'];
export type LcTab = 'results' | 'cards' | 'rules';
export const LC_TABS: [LcTab, string][] = [['results', 'Results'], ['cards', 'Find a card'], ['rules', 'Rules']];
export const lcTab = (v: string | undefined, ready = true): LcTab => (LC_TABS.some(([k]) => k === v) ? (v as LcTab) : ready ? 'results' : 'rules');

export function loyaltyRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  if (role === 'BRANCH') return path === '#/loyalty-cards' ? { pathname: '/loyalty/branch' } : null;
  if (!LC_OFFICE.includes(role ?? '')) return null;
  const one = /^#\/loyalty-cards\/(\d+)$/.exec(path);
  if (one) return { pathname: '/loyalty/[id]', params: { id: one[1] } };
  if (path !== '#/loyalty-cards') return null;
  const tab = new URLSearchParams(q).get('tab') ?? undefined;
  return { pathname: '/loyalty', params: tab && lcTab(tab) === tab ? { tab } : {} };
}

type Tone = 'ok' | 'bad' | 'plain' | 'gold';
export interface Program { name_en: string; name_ar: string; need: number; reward_en: string; reward_ar: string; cost_h: number; min_h: number; day_max: number; valid_days: number; active: number | boolean; auto_on: number | boolean }
export interface Figures { id: number | null; name: string | null; cards: number; branch: number; till: number; missing: number; small: number; undone: number; rewards: number; cost_h: number }
export interface Doubt { id: number; card_id: number; biz_date: string; receipt: string | null; check_state: string; total_h: number | null; branch_name: string | null; by_name: string | null; name: string | null; phone: string | null }
export interface Overview { days: number; keys: boolean; wallet: { apple: boolean; google: boolean }; program: Program | null; defaults: Program;
  totals: { cards: number; new_cards: number; stamps: number; to_check: number; rewards: number; cost_h: number; waiting: number };
  branches: Figures[]; people: Figures[]; doubt: Doubt[]; shown: number; codes: { code: string; name: string }[] }
export interface Mark { id: number; kind: string; n: number; biz_date: string; receipt: string | null; note: string | null; check_state: string; void_at: string | null; void_why: string | null; void_by_name: string | null; branch_name: string | null; by_name: string | null }
export interface Reward { id: number; reward_en: string; reward_ar: string; ready_at: string; ends_on: string; used_at: string | null; state: string; branch_name: string | null; by_name: string | null }
export interface CardView { id: number; code: string; name: string | null; phone: string | null; since: string; confirmed: boolean; stamps: number; owes: number; need: number; joined_branch: string | null; marks: Mark[]; rewards: Reward[] }
export interface BranchCard { id: number; code: string; name: string | null; phone: string | null; stamps: number; need: number; day_full: boolean; unproven?: boolean; rewards: { id: number; reward_en: string; reward_ar: string; ends_on: string }[];
  undo: { kind: 'stamp' | 'reward'; id: number; receipt?: string | null; reward_en?: string; reward_ar?: string; at: string }[] }
export interface BranchHome { active: boolean; keys: boolean; program: Program | null;
  marks: { id: number; at: string; name: string | null; phone: string | null; receipt: string | null; by_name: string | null; check_state: string; void_at: string | null; void_why: string | null }[];
  rewards: { id: number; at: string; name: string | null; phone: string | null; reward_en: string; reward_ar: string; by_name: string | null }[] }
export interface Poster { name_en: string; name_ar: string; need: number; reward_en: string; reward_ar: string; min_h: number; branch_name: string | null; qr: string }

// the same words as the website
export const LC_CHECK: Record<string, [string, Tone]> = { WAITING: ['Waiting for the till', 'plain'], OK: ['Found in the till', 'ok'], SMALL: ['Order too small', 'bad'], MISSING: ['Not in the till', 'bad'], USED: ['Order already gave a stamp', 'plain'] };
export const LC_KIND: Record<string, string> = { BRANCH: 'Branch', TILL: 'From the till', CORRECTION: 'Correction' };
export const LC_BACK: Record<string, string> = { UNDO: 'Taken back by the branch', REFUND: 'Order refunded or cancelled', USED: 'The order had already given a stamp' };
export const LC_REWARD: Record<string, [string, Tone]> = { READY: ['Ready to use', 'gold'], USED: ['Reward given', 'ok'], ENDED: ['Expired', 'plain'], BACK: ['Taken back', 'plain'] };

export const rewardOf = (r: { reward_en?: string; reward_ar?: string }, lang: string) => (lang === 'ar' ? r.reward_ar || r.reward_en : r.reward_en) || '';
export const programName = (p: Pick<Program, 'name_en' | 'name_ar'>, lang: string) => (lang === 'ar' ? p.name_ar || p.name_en : p.name_en);
/** What was typed or scanned: with a letter in it, it is a card's code; without one, a mobile number. */
export const lookFor = (v: string): { phone: string } | { code: string } => (/[A-Za-z]/.test(v) ? { code: v.trim() } : { phone: v.trim() });
/** A row of the QR code as runs of dark squares: [where it starts, how many]. */
export function runs(row: string): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < row.length; i++) if (row[i] === '1') { const last = out[out.length - 1]; if (last && last[0] + last[1] === i) last[1]++; else out.push([i, 1]); }
  return out;
}

const RULE_KEYS = ['name_ar', 'name_en', 'reward_ar', 'reward_en', 'need', 'min', 'day_max', 'valid_days', 'cost'] as const;
export const rulesForm = (p: Program): Record<string, string> => ({ name_ar: p.name_ar, name_en: p.name_en, reward_ar: p.reward_ar, reward_en: p.reward_en, need: String(p.need), min: (p.min_h / 100).toFixed(2), day_max: String(p.day_max), valid_days: String(p.valid_days), cost: (p.cost_h / 100).toFixed(2) });
export const rulesBody = (v: Record<string, string>, auto: boolean) => ({ ...Object.fromEntries(RULE_KEYS.map((k) => [k, (v[k] ?? '').trim()])), auto_on: auto });

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const arStamps = (n: number) => (n === 2 ? 'كل ختمين' : n <= 10 ? `كل <b>${n}</b> أختام` : `كل <b>${n}</b> ختمًا`);
/** The sheet for the counter, in both languages, ready to print. */
export function posterHtml(p: Poster): string {
  const min = p.min_h ? (p.min_h / 100).toFixed(2).replace(/\.00$/, '') : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:-apple-system,"Geeza Pro",Roboto,"Noto Naskh Arabic",sans-serif;text-align:center;margin:16mm;font-size:20pt;color:#000}h1{font-size:34pt;margin:0 0 4mm}p{margin:3mm 0}img{width:10cm;height:10cm;margin:6mm 0}small{color:#555}</style></head><body>
<div dir="rtl" lang="ar"><h1>${esc(p.name_ar)}</h1><p>${arStamps(p.need)} تعطيك: <b>${esc(p.reward_ar)}</b></p></div><img src="${esc(p.qr)}">
<div dir="rtl" lang="ar"><p><b>امسح الرمز بكاميرا جوالك وافتح بطاقتك</b></p>${min ? `<p>كل طلب من ${min} ريال فأكثر يعطيك ختمًا</p>` : ''}</div>
<div dir="ltr" lang="en"><h1>${esc(p.name_en)}</h1><p><b>${p.need}</b> stamps bring you: <b>${esc(p.reward_en)}</b></p><p>Scan the code with your phone’s camera and open your card</p>${min ? `<p>Every order of ${min} riyals or more gives a stamp</p>` : ''}</div>${p.branch_name ? `<small>${esc(p.branch_name)}</small>` : ''}</body></html>`;
}
