// Ratings, native (the website's Marketing → Ratings): what customers answered when they were asked, the day after, how their order was.
// Pure functions only, so node can test them without a phone.
import type { CrmBackMessage, CrmSending } from './crm-core';
import type { Follow } from './complaints-core';

export const RT_REASON: Record<string, string> = { FOOD: 'Taste or quality', WRONG: 'Missing or wrong item', SLOW: 'It took too long', STAFF: 'The staff', DELIVERY: 'The delivery##rating' };
export interface RtSetup { state: 'on' | 'off' | 'paused'; pause_reason: string | null; daily: number; gap: number; places: string[]; text_ar: string; text_en: string; message: CrmBackMessage['message'];
  next_day: string | null; full: boolean; waiting: number; failed: number; reasons: { reason: string; n: number }[]; can_switch: boolean; sending: Pick<CrmSending, 'ready' | 'from' | 'to' | 'daily'> }
export interface RtBranch { lw_branch: string; branch_name: string; asked: number; rated: number; low: number; average: number | null }
export interface RtRow { id: number; stars: number; reason: string | null; comment: string | null; rated_at: string; order_day: string; order_number: string; branch_name: string; complaint: Pick<Follow, 'state' | 'late'> | null; open: boolean }
export interface Ratings { days: number; totals: { asked: number; rated: number; low: number; average: number | null }; branches: RtBranch[]; shown: number; ratings: RtRow[]; setup: RtSetup }

export const rtAvg = (n: number | null | undefined) => (n == null ? '—' : n.toFixed(1));
export const rtStars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
export const rtQs = (days: string, low: boolean) => `days=${['7', '30', '90'].includes(days) ? days : '30'}${low ? '&low=1' : ''}`;
/** What a branch has besides its average. */
export const rtLine = (b: RtBranch, t: (s: string) => string) => [`${t('Ratings received')}: ${b.rated}`, `${t('3 stars or less')}: ${b.low}`, `${t('Customers asked')}: ${b.asked}`].join(' · ');
