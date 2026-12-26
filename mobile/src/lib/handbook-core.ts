// The staff handbook, native (the website's #/handbook, public/handbook.js): the company's own rules and ways of working
// in English and Arabic. Everyone reads and asks; managers write pages; the administrator publishes them.
// Pure functions only, so node can test them without a phone (no value imports but the AI conversation and the date's shape).
import { newAsk, type AskTurn } from './ai-core.ts';
import type { NativeRoute } from './orders-core.ts';
import { fmtDate } from './format.ts';

/** Where the handbook's links open; the same screens for every person who signs in. */
export function handbookRoute(href: string): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = new URLSearchParams(q);
  if (path === '#/handbook') return { pathname: '/handbook', params: query.get('q') ? { q: query.get('q')! } : {} };
  if (path === '#/handbook/ask') return { pathname: '/handbook/ask', params: {} };
  if (path === '#/handbook/new') return { pathname: '/handbook/edit', params: {} };
  const edit = /^#\/handbook\/edit\/(\d+)$/.exec(path);
  if (edit) return { pathname: '/handbook/edit', params: { id: edit[1], ...(/^\d+$/.test(query.get('from') ?? '') ? { from: query.get('from')! } : {}) } };
  const page = /^#\/handbook\/(\d+)$/.exec(path);
  if (page) { const lang = query.get('lang'); return { pathname: '/handbook/[id]', params: { id: page[1], ...(lang === 'en' || lang === 'ar' ? { lang } : {}) } }; }
  return null;
}

export type Lang = 'en' | 'ar';
export interface Words { title_en: string; title_ar: string; body_en: string; body_ar: string }
export type HbStatus = 'DRAFT' | 'WAITING' | 'RETURNED' | 'PUBLISHED' | 'REPLACED';
export interface HbList {
  topics: string[]; total: number; can_write: boolean; can_publish: boolean; ask_ready: boolean;
  pages: { id: number; topic: string; title_en: string; title_ar: string; version: number; published_at: string; is_new: boolean }[];
  working?: { id: number; topic: string; status: HbStatus; title_en: string; title_ar: string; return_reason: string | null; updated_at: string; written_by: string | null; has_live: boolean }[];
  taken_out?: { id: number; topic: string; title_en: string; title_ar: string; archived_at: string | null }[];
}
export interface HbPage {
  id: number; topic: string; archived: boolean; can_write: boolean; can_publish: boolean;
  live: (Words & { version: number; published_at: string }) | null;
  working?: (Words & { topic: string; can_drop: boolean; status: HbStatus; note: string | null; return_reason: string | null; stamp: string | number }) | null;
  versions?: { id: number; n: number; note: string | null; status: HbStatus; published_at: string; written_by: string | null; published_by: string | null }[];
}
export type HbVersion = Words & { id: number; version: number };

// The website's words, with the badge colour each uses there.
export const HB_TOPIC: Record<string, string> = { WORK: 'Working here', SHIFT: 'Opening and closing the branch', FOOD: 'Food safety', SERVICE: 'Serving customers', KITCHEN: 'Kitchen',
  CASH: 'Cash and tills', SAFETY: 'Safety and emergencies', PEOPLE: 'Leave, pay and conduct', OTHER: 'Other' };
export const HB_STATE: Record<HbStatus | 'OUT', [string, 'plain' | 'info' | 'bad' | 'ok']> = { DRAFT: ['Draft', 'plain'], WAITING: ['Waiting to be published', 'info'], RETURNED: ['Sent back', 'bad'],
  PUBLISHED: ['Published', 'ok'], REPLACED: ['Earlier version', 'plain'], OUT: ['Taken out', 'plain'] };

/** The day in Riyadh of a moment the server wrote. */
export const hbDay = (iso: string) => fmtDate(new Date(Date.parse(iso) + 3 * 3600e3).toISOString());
/** A page is written in both languages; a draft may have only one so far. */
export const hbTitle = (p: Pick<Words, 'title_en' | 'title_ar'>, lang: Lang) => (lang === 'ar' ? p.title_ar || p.title_en : p.title_en || p.title_ar);
export const hbText = (p: Pick<Words, 'body_en' | 'body_ar'>, lang: Lang) => (lang === 'ar' ? p.body_ar || p.body_en : p.body_en || p.body_ar);

export type HbBlock = { kind: 'heading' | 'text' | 'point'; text: string } | { kind: 'step'; n: number; text: string };
/** The page's text in pieces, by the same rules as the website: "# " a heading, "- " a point, "1. " a numbered step, an empty line a new paragraph. */
export function hbBlocks(body: string | null | undefined): HbBlock[] {
  const out: HbBlock[] = [];
  let para: string[] = [], step = 0;
  const flush = () => { if (para.length) out.push({ kind: 'text', text: para.join('\n') }); para = []; };
  for (const raw of String(body ?? '').split('\n')) {
    const line = raw.trim();
    const head = /^#+\s+(.+)$/.exec(line), dot = /^[-*•]\s+(.+)$/.exec(line), num = /^([0-9٠-٩]+)[.)-]\s+(.+)$/.exec(line);
    if (num) {
      flush();
      // steps count on from the first number of their list, as the website's list does
      step = step ? step + 1 : Number(num[1].replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) || 1;
      out.push({ kind: 'step', n: step, text: num[2] });
      continue;
    }
    step = 0;
    if (dot) { flush(); out.push({ kind: 'point', text: dot[1] }); } else if (head) { flush(); out.push({ kind: 'heading', text: head[1] }); } else if (!line) flush(); else para.push(line);
  }
  flush();
  return out;
}

// ── writing ──
export type HbForm = Words & { topic: string; note: string };
/** What the form starts with: the draft, else an earlier text being used again, else the published page. */
export function hbForm(p: HbPage | null, old?: HbVersion | null): HbForm {
  const v: Partial<Words> = p?.working || old || p?.live || {};
  return { topic: p?.working?.topic ?? p?.topic ?? 'WORK', note: p?.working?.note ?? '', title_en: v.title_en ?? '', title_ar: v.title_ar ?? '', body_en: v.body_en ?? '', body_ar: v.body_ar ?? '' };
}
export const hbChanged = (a: HbForm, b: HbForm) => (Object.keys(a) as (keyof HbForm)[]).some((k) => a[k] !== b[k]);
/** Sending and publishing need both languages; a draft does not. */
export const hbComplete = (f: HbForm) => [f.title_en, f.title_ar, f.body_en, f.body_ar].every((x) => x.trim() !== '');

// ── asking ──
export interface HbTurn extends AskTurn { pages?: { id: number; title_en: string; title_ar: string }[] }
export const askHandbook = newAsk<HbTurn>();
