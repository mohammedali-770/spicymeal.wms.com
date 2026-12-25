// Reviews and written warnings, native (the website's HrReviews, HrReviewPerson and HrWarning in public/hr.js): the
// shapes of /api/hr/reviews* and /api/hr/warnings*, and small pure helpers that are tested. HR and the direct manager
// write and open them; the person sees only the warning letters addressed to them.
import { fmtDate } from './format.ts';
import type { Tone } from './me-core.ts';

export interface ReviewPersonRow {
  id: number; staff_no: string; name: string; name_en: string | null; job_title: string | null; place: string | null; status: string; reviews: number;
  last_review: { period_from: string; period_to: string; overall: number } | null; warnings_year: number;
}
export interface ReviewList { hr: boolean; people: ReviewPersonRow[]; summary: { people: number; not_reviewed: number; with_warnings: number } }
export interface ReviewRow { id: number; period_from: string; period_to: string; overall: number; by_name: string | null; created_at: string; can_edit: boolean }
export interface WarningRow {
  id: number; ref_no: string; level: string; level_label: string; reason_kind: string; reason_label: string; incident_date: string; lang: 'en' | 'ar';
  status: 'ISSUED' | 'WITHDRAWN'; issued_by_name: string | null; issued_at: string; seen_at: string | null; read_at: string | null; withdraw_reason: string | null;
}
export interface ReviewPerson {
  staff: { id: number; staff_no: string; name: string; name_en: string | null; job_title: string | null; place: string | null; status: string };
  reviews: ReviewRow[]; warnings: WarningRow[]; criteria: [string, string][]; score_words: Record<string, string>; levels: [string, string][]; reasons: [string, string][];
  next_level: string; default_period: { from: string; to: string }; today: string; can: { write: boolean; withdraw: boolean };
  views: { what: string; at: string; by_name: string }[] | null;
}
export interface Review extends ReviewRow {
  scores: Record<string, number>; lines: { key: string; label: string; score: number | null; word: string | null }[];
  facts: { late_days?: number; absent_days?: number; leave_days?: number; warnings?: number }; strengths: string | null; improve: string | null; goals: string | null;
}
export interface Warning extends WarningRow {
  title: string; body: string; company: string; signatory: string | null; date: string; mine: boolean;
  staff: { id: number; staff_no: string; name: string }; can: { read: boolean; withdraw: boolean };
}
export interface MyWarning { id: number; ref_no: string; level_label: string; status: 'ISSUED' | 'WITHDRAWN'; issued_at: string; seen_at: string | null; read_at: string | null }

// The status of a warning letter, as the website's badge words and colours.
export const WARN_ST: Record<string, [string, Tone]> = {
  W_NEW: ['Not opened yet', 'info'], W_SEEN: ['Opened, not confirmed', 'info'], W_READ: ['Read and confirmed', 'ok'], WITHDRAWN: ['Withdrawn', 'plain'],
};
export function warnStatus(w: { status: string; seen_at?: string | null; read_at: string | null }): [string, Tone] {
  return WARN_ST[w.status === 'WITHDRAWN' ? 'WITHDRAWN' : w.read_at ? 'W_READ' : w.seen_at ? 'W_SEEN' : 'W_NEW'];
}
export const VIEW_WHAT: Record<string, string> = { FILE: 'This page', REVIEW: 'A review', WARNING: 'A written warning' };

export const period = (x: { period_from: string; period_to: string }) => `${fmtDate(x.period_from)} – ${fmtDate(x.period_to)}`;
export const score = (v: number) => v.toFixed(1);
export const personMatches = (p: { staff_no: string; name: string; name_en?: string | null }, q: string) => !q.trim() || `${p.staff_no} ${p.name} ${p.name_en ?? ''}`.toLowerCase().includes(q.trim().toLowerCase());

// The choices of one score line: 5 first, each with its word.
export function scoreChoices(words: Record<string, string>, t: (s: string) => string) {
  return [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} · ${t(words[String(n)] ?? '')}` }));
}
// What the review form sends: the six scores as numbers under their keys.
export function reviewBody(staffId: number, criteria: [string, string][], v: Record<string, string>) {
  return { staff_id: staffId, period_from: v.period_from, period_to: v.period_to, scores: Object.fromEntries(criteria.map(([k]) => [k, Number(v['s_' + k])])),
    strengths: v.strengths ?? '', improve: v.improve ?? '', goals: v.goals ?? '' };
}
