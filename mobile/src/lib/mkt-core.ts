// Marketing, native (the website's #/instagram, administrator and marketing): the Instagram post plan, comments and
// complaints waiting for a reply, the weekly check, the branches post, the offer check, short links and phone orders.
// Nothing is posted or answered from here: the person shares the text to Instagram, does it there, then records it.
// Pure functions only, so node can test them without a phone.
import type { NativeRoute } from './orders-core';

export const MKT_ROLES = ['ADMIN', 'MARKETING'];
export type MktTab = 'overview' | 'plan' | 'comments' | 'complaints' | 'ratings' | 'week' | 'branches' | 'offers' | 'links' | 'phone';
export const MKT_TABS: [MktTab, string][] = [['overview', 'Overview'], ['plan', 'Post plan'], ['comments', 'Comments'], ['complaints', 'All complaints'], ['ratings', 'Ratings'],
  ['week', 'Weekly check'], ['branches', 'Branches post'], ['offers', 'Offer check'], ['links', 'Links'], ['phone', 'Phone orders']];
export const IG_KIND: Record<string, string> = { PHOTO: 'Photo', CAROUSEL: 'Carousel', REEL: 'Reel', STORY: 'Story' };
export const IG_THEME: Record<string, string> = { OFFER: 'Offer', QUIZ: 'Question or quiz', PRODUCT: 'Product', BRAND: 'Brand story', BRANCHES: 'Branches', OCCASION: 'Occasion', OTHER: 'Other' };
// 'Posted' alone reads as a posted journal in Arabic, so the app says where it was posted.
export const IG_PSTATUS: Record<string, string> = { PLANNED: 'Planned', READY: 'Ready to post', POSTED: 'Posted on Instagram', SKIPPED: 'Skipped' };
export const IG_PTONE: Record<string, 'plain' | 'info' | 'ok' | 'bad'> = { PLANNED: 'plain', READY: 'info', POSTED: 'ok', SKIPPED: 'bad' };
export const IG_TOPIC: Record<string, string> = { OFFER: 'Asks for an offer', DELIVERY: 'Delivery complaint', QUALITY: 'Food or taste complaint', SLOW: 'Slow or late order',
  PHONE: 'Could not reach us by phone', STAFF: 'Staff or service complaint', NEW_BRANCH: 'Wants a new branch', MENU: 'Menu request', QUESTION: 'Question', PRAISE: 'Praise',
  SPAM: 'Spam or job request', OTHER: 'Other' };
export const IG_COMPLAINTS = ['DELIVERY', 'QUALITY', 'SLOW', 'PHONE', 'STAFF'];
export const IG_CHANNEL: Record<string, string> = { INSTAGRAM: 'Instagram', GOOGLE: 'Google Maps', DELIVERY_APP: 'Delivery app', CALL: 'Phone call', WHATSAPP: 'WhatsApp', OTHER: 'Other' };
export const IG_CSTATUS: Record<string, string> = { OPEN: 'Waiting for a reply', REPLIED: 'Replied', DM: 'Moved to private message', HIDDEN: 'Hidden', NO_REPLY: 'No reply needed' };
export const IG_CTONE: Record<string, 'warn' | 'ok' | 'plain'> = { OPEN: 'warn', REPLIED: 'ok', DM: 'ok', HIDDEN: 'plain', NO_REPLY: 'plain' };
export const IG_ACCOUNT = 'https://www.instagram.com/spicymeal/';
/** Sunday first (the restaurant's week); the server's weekday is 0 = Monday. */
export const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5];
export const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** 10 AM to 9 AM, so the night sits together. */
export const PHONE_HOURS = [...Array(24).keys()].map((i) => (i + 10) % 24);

export function mktRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!MKT_ROLES.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  if (path !== '#/instagram') return null;
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  return { pathname: '/mkt', params };
}

// ── shapes (GET /api/instagram*, /api/marketing/*) ──
export interface IgPost { id: number; plan_day: string; kind: string; theme: string; title: string; caption_ar: string | null; caption_en: string | null; hashtags: string | null;
  visual_brief: string | null; status: string; post_url: string | null; posted_at: string | null; likes: number | null; comments: number | null; views: number | null; notes: string | null;
  publish?: { state: string; publish_at: string; error: string | null } | null }
export interface IgWeek { week_start: string; week_end: string; topics: { topic: string; n: number }[]; branches: { branch_name: string; n: number; complaints: number }[];
  open_complaints: number; posted: number; likes: number; planned: number }
export interface IgOverview { today: string; last_posted: string | null; days_since_post: number | null; next: IgPost[]; overdue: number; open_comments: number;
  open_by_topic: { topic: string; n: number }[]; open_complaints: number; last_check: { week_start: string } | null; starter_loaded: boolean; week: IgWeek }
export interface IgComment { follow?: import('./complaints-core').Follow; id: number; post_url: string | null; author: string | null; comment_text: string; comment_day: string | null; channel: string; topic: string;
  branch_id: number | null; branch_name: string | null; reply_draft: string | null; status: string }
export interface IgBranch { branch_id: number; branch_name: string; name_ar: string | null; area: string | null; hours: string | null; delivery_apps: string | null; map_url: string | null; show_in_post: number }
export interface IgCheck { week_start: string; followers: number | null; posts_in_week: number | null; summary: string; urgent: string | null }
export interface MkComplaints { branches: { branch_id: number | null; branch_name: string | null; total: number; open: number; channels: Record<string, number> }[]; topics: { topic: string; n: number }[] }
export interface MkOffer { id: number; name: string; start_day: string; end_day: string; lw_branches: string | null; code: string | null; notes: string | null;
  web_show?: number; title_ar?: string | null; title_en?: string | null; text_ar?: string | null; text_en?: string | null; photo?: string | null }
export interface MkSide { orders_per_day: number; sales_per_day_h: number | null; avg_ticket_h: number | null; discounted_share: number | null }
export interface LkVisits { visits: number; scans: number }
export interface MkLink { id: number; code: string; name: string; target: string; last_day: string | null; offer_id: number | null; offer_name: string | null; active: number; on_page: number;
  title_ar: string | null; title_en: string | null; place: number | null; state: 'ON' | 'ENDED' | 'OFF'; week: LkVisits; month: LkVisits; all: LkVisits }
export interface MkLinks { base: string; today: string; links: MkLink[]; page: { week: LkVisits; month: LkVisits; all: LkVisits };
  offers: { id: number; name: string; start_day: string; end_day: string }[]; pages: { slug: string; title_ar: string; title_en: string; path: string }[] }
export interface MkLinkDays { id: number; days: { day: string; visits: number; scans: number }[] }
export interface MkQr { id: number; code: string; name: string; url: string; rows: string[] }
export interface MkOfferCheck { offer: MkOffer; links?: ({ id: number; name: string; code: string } & LkVisits)[]; last_day: string | null; before: { from: string; to: string }; during: { from: string; to: string }; after: { from: string; to: string };
  after_ready: boolean; during_complete: boolean; all_branches: boolean; lift: number | null;
  total: { sales_change: number | null; orders_change: number | null; after_sales_change: number | null }; others: { sales_change: number | null } | null;
  branches: { lw_branch: string; name_en: string | null; new_branch?: boolean; before: MkSide; during: MkSide; orders_change: number | null; sales_change: number | null; after_sales_change: number | null }[] }
export interface MkPhone { last_day: string | null; orders: number; share: number | null; grid: { weekday: number; hour: number; avg_n: number }[];
  branches: { lw_branch: string; name_en: string | null; orders: number; prev_orders: number; change: number | null; sales_h: number; share_of_sales: number | null }[] }

// ── figures ──
const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const igNum = (n: number | string | null | undefined) => (n == null || n === '' ? '—' : `${Number(n) < 0 ? '-' : ''}${group(String(Math.round(Math.abs(Number(n)))))}`);
/** Halalas to whole riyals. */
export const mkMoney = (h: number | null | undefined) => (h == null ? '—' : igNum(h / 100));
export const mkPct = (x: number | null | undefined) => (x == null ? '—' : `${x > 0 ? '+' : ''}${(x * 100).toFixed(1)}%`);
export const share = (x: number | null | undefined) => (x == null ? '—' : `${(x * 100).toFixed(0)}%`);
/** What goes to Instagram for a post: the Arabic caption and the hashtags. */
export const captionText = (p: { caption_ar: string | null; hashtags: string | null }) => [p.caption_ar, p.hashtags].filter(Boolean).join('\n\n');
export const offerBranches = (o: { lw_branches: string | null }): string[] => { try { return o.lw_branches ? JSON.parse(o.lw_branches) as string[] : []; } catch { return []; } };
/** The phone-orders grid as rows (Sunday first) and columns (10 AM first). */
export function phoneGrid(grid: { weekday: number; hour: number; avg_n: number }[]): (number | null)[][] {
  return WEEK_ORDER.map((wd) => PHONE_HOURS.map((h) => grid.find((g) => g.weekday === wd && g.hour === h)?.avg_n || null));
}
// ── short links (src/links.js) ──
export const LK_STATE: Record<MkLink['state'], [string, 'ok' | 'warn' | 'plain']> = { ON: ['In use', 'ok'], ENDED: ['Ended', 'warn'], OFF: ['Switched off', 'plain'] };
export const lkUrl = (base: string, code: string) => `${base}/go/${code}`;
export const lkSum = (links: MkLink[], when: 'week' | 'month', what: keyof LkVisits) => links.reduce((n, l) => n + l[when][what], 0);
/** One row of a QR code as [dark?, how many squares], so a row is a few strips rather than one view a square. */
export function qrRuns(row: string): [boolean, number][] {
  const out: [boolean, number][] = [];
  for (const c of row) { const dark = c === '1', last = out[out.length - 1]; if (last && last[0] === dark) last[1] += 1; else out.push([dark, 1]); }
  return out;
}
/** The comments list's query, like the website's. */
export function commentsQs(all: boolean, status: string): string {
  const q = new URLSearchParams(all ? { complaints: '1' } : { channel: 'INSTAGRAM' });
  if (status !== 'ALL') q.set('status', status || 'OPEN');
  return q.toString();
}
