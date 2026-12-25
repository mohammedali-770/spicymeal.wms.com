// Claude (AI), native (the website's #/brief, #/ask and #/ai, public/ai.js): the daily business brief and the Ask the ERP
// assistant for the administrator and the CFO, and the administrator's AI settings and usage.
// Pure functions only, so node can test them without a phone (no value imports from other modules).
import type { NativeRoute } from './orders-core';

export const AI_ROLES = ['ADMIN', 'CFO'];

/** Where #/brief, #/ask and #/ai open in the app; the settings are the administrator's only. */
export function aiRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!role || !AI_ROLES.includes(role)) return null;
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  if (path === '#/brief') {
    const params: Record<string, string> = {};
    if (/^\d{4}-\d{2}-\d{2}$/.test(query.day ?? '')) params.day = query.day;
    if (query.lang === 'en' || query.lang === 'ar') params.lang = query.lang;
    return { pathname: '/ai', params };
  }
  if (path === '#/ask') return { pathname: '/ai/ask', params: {} };
  if (path === '#/ai' && role === 'ADMIN') return { pathname: '/ai/settings', params: {} };
  return null;
}

// ── the daily brief (GET /api/ai/brief) ──
export interface BriefText { headline: string; highlights: string[]; concerns: string[]; actions: string[] }
export interface Brief {
  biz_date: string; status: 'RUNNING' | 'DONE' | 'FAILED'; content: { en?: BriefText; ar?: BriefText } | null;
  model: string | null; cost_micro: number | null; error: string | null; by_name: string | null; updated_at: string;
}
export interface BriefPage { days: { biz_date: string; status: Brief['status'] }[]; ai_ready: boolean; brief_enabled: boolean; brief_hour: string; can_write: boolean; brief: Brief | null }

/** The brief in the chosen language, or the English one when that language is missing. */
export function briefText(b: Brief | null, lang: 'en' | 'ar'): BriefText | null {
  if (!b || b.status !== 'DONE' || !b.content) return null;
  return b.content[lang] ?? b.content.en ?? b.content.ar ?? null;
}
/** A day in the list of briefs: ✕ when it failed, … while it is being written. */
export const dayLabel = (d: { biz_date: string; status: Brief['status'] }) => d.biz_date + (d.status === 'DONE' ? '' : d.status === 'FAILED' ? ' ✕' : ' …');

// ── Ask the ERP (POST /api/ai/ask) ──
export interface AskTurn { role: 'user' | 'assistant'; text: string }
export const ASK_EXAMPLES = ['How did sales do last week compared with the week before?', 'Which branch sold the most this month?',
  'What are the 5 best selling items in the last 30 days?', 'What is waiting for approval?', 'Which suppliers do we owe the most?'];

// ── the administrator's settings (GET and PUT /api/ai) ──
export interface AiSettings {
  enabled: boolean; model: string; monthly_cap_usd: number; brief_enabled: boolean; brief_hour: string;
  receipts_enabled?: boolean; email_enabled?: boolean; assistant_enabled?: boolean; handbook_enabled?: boolean;
}
export interface AiStatus {
  settings: AiSettings; ready: boolean; key_set: boolean; month: string; spent_micro: number; cap_micro: number;
  models: { id: string; label: string; in: number; out: number }[];
  by_feature: { feature: string; calls: number; failed: number; cost_micro: number }[];
  recent: { at: string; feature: string; name: string | null; input_tokens: number; output_tokens: number; cost_micro: number; status: 'OK' | 'ERROR'; error: string | null }[];
}
export interface AiForm { enabled: boolean; model: string; cap: string; brief_enabled: boolean; brief_hour: string; receipts_enabled: boolean; email_enabled: boolean; assistant_enabled: boolean; handbook_enabled: boolean }
export const AI_FEATURE: Record<string, string> = { brief: 'Daily Brief', receipts: 'Reading receipts', email: 'Email helper', assistant: 'Ask the ERP', social: 'Customer Inbox', handbook: 'Ask the handbook' };
export const BRIEF_HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));

/** The form from the server's settings; a feature switch the server has not stored yet is on. */
export const aiForm = (s: AiSettings): AiForm => ({
  enabled: !!s.enabled, model: s.model, cap: String(s.monthly_cap_usd ?? ''), brief_enabled: !!s.brief_enabled, brief_hour: s.brief_hour,
  receipts_enabled: s.receipts_enabled !== false, email_enabled: s.email_enabled !== false, assistant_enabled: s.assistant_enabled !== false,
  handbook_enabled: s.handbook_enabled !== false,
});
/** What PUT /api/ai is sent (the same as the website's form). */
export const aiSaveBody = (f: AiForm) => ({
  enabled: f.enabled, model: f.model, monthly_cap_usd: f.cap.trim(), brief_enabled: f.brief_enabled, brief_hour: f.brief_hour,
  receipts_enabled: f.receipts_enabled, email_enabled: f.email_enabled, assistant_enabled: f.assistant_enabled,
  handbook_enabled: f.handbook_enabled,
});
export const aiChanged = (a: AiForm, b: AiForm) => (Object.keys(a) as (keyof AiForm)[]).some((k) => a[k] !== b[k]);
/** Dollars from millionths of a dollar: 4 decimals for amounts under a cent, as on the website. */
export const aiUsd = (micro: number | null | undefined) => `$${(Number(micro || 0) / 1e6).toFixed(micro && micro < 1e4 ? 4 : 2)}`;
/** How much of the monthly cap is spent, 0-100 (100 when there is no cap). */
export const capUsed = (spent: number, cap: number) => (cap ? Math.min(100, Math.round((spent / cap) * 100)) : 100);
/** The status line at the top of the settings. */
export const aiState = (s: Pick<AiStatus, 'ready' | 'key_set'>): [string, 'ok' | 'warn'] =>
  (s.ready ? ['AI is connected and switched on.', 'ok'] : !s.key_set ? ['AI is not working yet: the key is not on the server.', 'warn'] : ['AI is switched off.', 'warn']);

// A conversation kept while the app is open. clear() empties it and starts a new generation, so an answer still on its way
// for the old conversation is dropped. "New conversation" and signing out both clear, so the next person to sign in on the
// phone never sees or sends the last person's questions.
export interface AskKept<T extends AskTurn = AskTurn> { turns: () => T[]; gen: () => number; clear: () => void; store: (gen: number, turns: T[]) => boolean }
const kept: AskKept<never>[] = [];
export function newAsk<T extends AskTurn = AskTurn>(): AskKept<T> {
  let gen = 0, turns: T[] = [];
  const one: AskKept<T> = {
    turns: () => turns, gen: () => gen, clear: () => { gen += 1; turns = []; },
    // stores turns for the generation they belong to; returns false (and stores nothing) if that conversation was cleared
    store: (g, h) => { if (g !== gen) return false; turns = h.slice(-20); return true; },
  };
  kept.push(one as unknown as AskKept<never>);
  return one;
}
/** Signing out: every conversation with the AI is emptied. */
export const clearAllAsk = () => { for (const k of kept) k.clear(); };
export const askErp = newAsk();
