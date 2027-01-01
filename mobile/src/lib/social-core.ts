// Customer Inbox, native (the website's #/social, administrator and marketing): chats, comments and reviews from
// Instagram, Google Maps and WhatsApp, answered from here. The accounts are connected on the website.
// Pure functions only, so node can test them without a phone.
import type { NativeRoute } from './orders-core';

export const SOCIAL_ROLES = ['ADMIN', 'MARKETING'];
export const SO_PLATFORM: Record<string, string> = { INSTAGRAM: 'Instagram', GOOGLE: 'Google Maps', WHATSAPP: 'WhatsApp', WEBSITE: 'Website' };
/** What a message from the website's contact form is about. */
export const SO_ABOUT: Record<string, string> = { GENERAL: 'General question', COMPLAINT: 'Customer complaint', BRANCH: 'Note about a branch', BUSINESS: 'Business inquiry', SUPPORT: 'Technical support', OTHER: 'Other' };
export const SO_KIND: Record<string, string> = { DM: 'Private chat', COMMENT: 'Comment', REVIEW: 'Customer review' };
/** The word for the kind of conversation; a message from the website's form is not a chat. */
export const soKind = (t: { platform: string; kind: string }) => (t.platform === 'WEBSITE' ? 'Contact form' : SO_KIND[t.kind] ?? t.kind);
export type SoView = 'open' | 'person' | 'drafts' | 'answered' | 'closed' | 'all';
export const SO_VIEWS: [SoView, string][] = [['open', 'Waiting'], ['person', 'Needs a person'], ['drafts', 'AI answers'], ['answered', 'Answered'], ['closed', 'Closed'], ['all', 'All conversations']];
export const SO_STATUS: Record<string, [string, 'warn' | 'ok' | 'plain']> = { OPEN: ['Waiting for a reply', 'warn'], ANSWERED: ['Answered', 'ok'], CLOSED: ['Closed', 'plain'] };
export const SO_REASON: Record<string, string> = { COMPLAINT: 'a complaint or a low rating', ORDER: 'a problem with an order', REFUND: 'a refund or money', HEALTH: 'allergy or health', ANGRY: 'the customer is angry',
  ASKED_PERSON: 'the customer asked for a person', UNSURE: 'the AI was not sure of the answer', NUMBER: 'the AI’s answer had a number or a link that is not in our facts, so check it',
  FILE: 'the customer sent a photo, a voice message or a file', LIMIT: 'the AI already answered many times today in this chat', FAILED: 'the AI could not answer or its answer did not go out' };
export const SO_FILE: Record<string, string> = { image: 'Photo', audio: 'Voice message', video: 'Video', document: 'File', sticker: 'Sticker', share: 'Shared post or file (open it on the platform)', location: 'Location',
  deleted: 'The customer deleted this message', stars: 'Stars only, without words' };
export const SO_MODES: [AiMode, string, string][] = [['OFF', 'Switched off', 'People answer everything.'],
  ['DRAFT', 'Trial: the AI writes, a person sends', 'The answer waits in the Customer Inbox until Marketing checks it and presses Send.'],
  ['AUTO', 'Automatic', 'The AI answers simple questions and thanks by itself. Complaints, low ratings, refunds, order problems, photos and anything it is not sure of go to a person.']];

export function socialRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!SOCIAL_ROLES.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  if (path === '#/social/connections') return { pathname: '/social/settings' };
  const id = /^#\/social\/(\d+)$/.exec(path)?.[1];
  if (id) return { pathname: '/social/[id]', params: { id } };
  if (path !== '#/social') return null;
  const view = new URLSearchParams(q).get('view');
  return SO_VIEWS.some(([k]) => k === view) ? { pathname: '/social', params: { view: view! } } : { pathname: '/social' };
}

// ── shapes (GET /api/social*) ──
export type AiMode = 'OFF' | 'DRAFT' | 'AUTO';
export interface SoRow { id: number; platform: string; kind: string; customer_name: string | null; rating: number | null; status: string; last_at: string; preview: string | null; unread: number; ai_state: string | null; branch_name: string | null }
export interface SoList { view: SoView; page: number; page_size: number; total: number; threads: SoRow[]; counts: { open: number; person: number; drafts: number }; ai_mode: AiMode; connected: boolean }
export interface SoMessage { id: number; direction: 'IN' | 'OUT'; body: string | null; file_kind: string | null; has_file: boolean; status: string; delivery: string | null; error: string | null; private_reply: number; by_ai: number; at: string; by_name: string | null }
export interface SoThread {
  thread: { id: number; platform: string; kind: string; customer_name: string | null; phone: string | null; email?: string | null; about?: string | null; post_url: string | null; post_text: string | null; place: string | null; rating: number | null; topic: string | null;
    branch_id: number | null; status: string; hidden: boolean; ai_state: string | null; ai_draft: string | null; ai_reason: string | null; ai_hold: boolean };
  messages: SoMessage[]; answer: { ok: boolean; until?: string; private_ok?: boolean }; ai_mode: AiMode; topics: string[]; branches: { id: number; branch_name: string }[];
}
export interface SoConnections { is_admin: boolean; ai_ready: boolean; settings: { wa_on: boolean; ai_mode: AiMode; ai_facts: string };
  accounts: { id: number; platform: string; name: string | null; last_ok_at: string | null; last_error: string | null }[] }

export const soStars = (n: number | null) => (n ? '★'.repeat(n) + '☆'.repeat(5 - n) : '');
/** The line under the name: what was written, or which kind of file came (the server sends "[image]"). */
export function soPreview(p: string | null): { text: string; own: boolean } {
  const kind = /^\[(\w+)\]$/.exec(p ?? '')?.[1];
  return kind ? { text: SO_FILE[kind] ?? 'File', own: true } : { text: p ?? '', own: false };
}
/** The views to show: the two AI ones only while the AI is on, or when something is waiting in them. */
export function soViews(l: Pick<SoList, 'ai_mode' | 'counts'>, now: SoView): [SoView, string, number][] {
  const n: Partial<Record<SoView, number>> = l.counts;
  return SO_VIEWS.filter(([k]) => l.ai_mode !== 'OFF' || (k !== 'drafts' && k !== 'person') || !!n[k] || k === now).map(([k, w]) => [k, w, n[k] ?? 0]);
}
/** What the reply box starts with: the AI's answer while the customer waits, otherwise nothing. */
export const soStart = (d: SoThread) => (d.thread.status === 'OPEN' && d.thread.ai_draft ? d.thread.ai_draft : '');
/** The reply box after new data: words the person typed are never replaced. */
export const soNextText = (text: string, start: string, next: string) => (text === start ? next : text);
export const soQs = (o: Record<string, string | number>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '').map(([k, v]) => [k, String(v)])).toString();
