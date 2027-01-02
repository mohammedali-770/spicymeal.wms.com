// Branch checklists, native (the website's #/checklists): the branch fills today's lists line by line, the office
// reads what was finished, missed and reported. The lists themselves are written on the website.
// Pure functions only, so they can be tested without a phone.
import type { NativeRoute } from './orders-core';

export type ChkTone = 'ok' | 'bad' | 'warn' | 'plain';
export type ChkStatus = 'TODO' | 'OPEN' | 'DONE' | 'DUE' | 'MISSED';
export type ChkResult = 'OK' | 'FAIL' | 'NA';

const OFFICE = ['ADMIN', 'CFO', 'ACCOUNTANT'];
export function checklistRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const r = role ?? '';
  if (path === '#/checklists') {
    if (r === 'BRANCH') return { pathname: '/checklists' };
    if (!OFFICE.includes(r)) return null;
    const { from, to } = Object.fromEntries(new URLSearchParams(q));
    return { pathname: '/checklists', params: { ...(from ? { from } : {}), ...(to ? { to } : {}) } };
  }
  const fill = /^#\/checklists\/fill\/(\d+)$/.exec(path);
  if (fill && r === 'BRANCH') return { pathname: '/checklists/[id]', params: { id: fill[1] } };
  return null;
}

// The website's words, with the badge colour each uses there.
// (## marks a word that already means something else in the app; only the part before it is shown)
export const CHK_KIND: Record<string, string> = { OPENING: 'Opening##checklist', CLOSING: 'Closing##checklist', CLEANING: 'Cleaning', FOOD_SAFETY: 'Food safety', OTHER: 'Other' };
export const CHK_STATE: Record<ChkStatus, [string, ChkTone]> = { TODO: ['Not started', 'plain'], OPEN: ['Started', 'warn'], DONE: ['Finished##checklist', 'ok'], DUE: ['Due today', 'plain'], MISSED: ['Missed', 'bad'] };
export const CHK_RESULT: Record<ChkResult, [string, ChkTone]> = { OK: ['OK', 'ok'], FAIL: ['Problem', 'bad'], NA: ['Not applicable', 'plain'] };

export interface TodayList { template_id: number; name: string; name_ar: string | null; kind: string; lines: number; answered: number; problems: number; status: ChkStatus; done_at: string | null }
export interface Today { day: string; lists: TodayList[]; earlier: { date: string; due: number; done: number }[] }
export interface GuideVideo { id: number; mime: string; size: number; parts: number }
export interface RunItem {
  id: number; text_en: string; text_ar: string | null; answer: 'CHECK' | 'NUMBER'; min_value: number | null; max_value: number | null; needs_photo: boolean;
  result: ChkResult | null; value: number | null; note: string | null; answer_id: number | null; maint_job_id: number | null; maint_number: string | null; photo_ids: number[];
  answered_by_name?: string | null;
  how_en?: string | null; how_ar?: string | null; ready_key?: string | null; guide_photo_id?: number | null; guide_video?: GuideVideo | null;
}
export interface Run { day?: string; template_id: number; name: string; name_ar: string | null; kind: string; run_id: number | null; run_date: string | null; status: ChkStatus;
  done_at: string | null; items: RunItem[]; answered: number; problems: number; branch_name?: string; done_by_name?: string | null }
export interface BranchRow { branch_id: number; branch_name: string; expected: number; done: number; missed: number; problems: number; done_pct: number | null }
export interface DueRow { date: string; branch_id: number; branch_name: string; template_id: number; name: string; name_ar: string | null; kind: string; status: ChkStatus; run_id: number | null; problems: number; done_at: string | null; done_by_name: string | null }
export interface ProblemRow { answer_id: number; value: number | null; note: string | null; maint_number: string | null; run_id: number; run_date: string; branch_name: string; name: string; name_ar: string | null;
  text_en: string; text_ar: string | null; answer: 'CHECK' | 'NUMBER'; min_value: number | null; max_value: number | null; answered_by_name: string | null; photo_ids: number[] }
export interface Results { from: string; to: string; today: string; can_edit: boolean; has_templates: boolean;
  totals: { expected: number; done: number; missed: number; problems: number; done_pct: number | null }; branches: BranchRow[]; runs: DueRow[]; problems: ProblemRow[]; all_branches: { id: number; branch_name: string }[] }

// names and lines are typed by the office in English and, if they wish, in Arabic
export const chkName = (o: { name: string; name_ar?: string | null }, lang: string) => (lang === 'ar' && o.name_ar ? o.name_ar : o.name);
export const chkLine = (i: { text_en: string; text_ar?: string | null }, lang: string) => (lang === 'ar' && i.text_ar ? i.text_ar : i.text_en);
// How a line is done right: the office's own photo or else the ready picture, a video, and steps (one on each line)
type How = Pick<RunItem, 'how_en' | 'how_ar' | 'ready_key' | 'guide_photo_id' | 'guide_video'>;
export const guidePart = (id: number, n: number) => `/api/checklists/guides/${id}/parts/${n}`;
export const howPicture = (i: How): string | null => (i.guide_photo_id ? guidePart(i.guide_photo_id, 0) : i.ready_key ? `/chk/${encodeURIComponent(i.ready_key)}.png` : null);
export const howSteps = (i: How, lang: string): string[] => ((lang === 'ar' && i.how_ar ? i.how_ar : i.how_en) || i.how_ar || '').split('\n').map((x) => x.trim()).filter(Boolean);
export const hasHow = (i: How) => !!(howPicture(i) || i.guide_video || howSteps(i, 'en').length);
/** The name a video is kept under on the phone; the player goes by its ending. */
export const guideVideoName = (v: GuideVideo) => `${v.id}.${v.mime === 'video/webm' ? 'webm' : v.mime === 'video/quicktime' ? 'mov' : 'mp4'}`;
/** The allowed range of a measured line, as a phrase and its numbers for t(). */
export function chkRange(i: { min_value: number | null; max_value: number | null }): [string, Record<string, number>] {
  if (i.min_value != null && i.max_value != null) return ['Allowed: {a} to {b}', { a: i.min_value, b: i.max_value }];
  return i.max_value != null ? ['Allowed: at most {a}', { a: i.max_value }] : ['Allowed: at least {a}', { a: i.min_value ?? 0 }];
}
/** What a measured value will be saved as, so the screen can say so before sending. */
export function inRange(i: { min_value: number | null; max_value: number | null }, v: number): boolean {
  return !((i.min_value != null && v < i.min_value) || (i.max_value != null && v > i.max_value));
}
/** A typed measurement: a number with at most two decimals (Arabic digits and a comma are accepted), or null. */
export function readValue(s: string): number | null {
  const k = s.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[,٫]/g, '.');
  return /^-?\d+(\.\d{1,2})?$/.test(k) ? Number(k) : null;
}
/** Can the checklist be finished, and if not, why (the server checks the same). */
export function finishBlock(r: Run): [string, Record<string, number>] | null {
  const open = r.items.filter((i) => !i.result).length;
  if (open) return open === 1 ? ['One line is not answered yet', {}] : ['{n} lines are not answered yet', { n: open }];
  const noPhoto = r.items.filter((i) => i.needs_photo && i.result !== 'NA' && !i.photo_ids.length).length;
  if (noPhoto) return noPhoto === 1 ? ['One line still needs its photo', {}] : ['{n} lines still need their photo', { n: noPhoto }];
  return null;
}
/** The day-by-day list on a phone: what needs a look first (missed, then finished with problems), newest first; 60 rows. */
export function runsToShow(rows: DueRow[]): DueRow[] {
  return rows.filter((x) => x.status === 'MISSED' || x.status === 'DONE' || x.status === 'OPEN').slice(0, 60);
}
