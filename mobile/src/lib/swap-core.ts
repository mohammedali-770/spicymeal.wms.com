// Shift swaps, native (the website's MeSwaps in public/hr.js): the shapes of /api/hr/me/swaps and small pure
// helpers that are tested. A person asks a colleague to exchange a coming day; the colleague answers; a manager approves.
import { fmtDate } from './format.ts';
import { SC_KIND } from './sched-core.ts';

export interface SwapHas { off: boolean; shifts: { kind: string; label: string; place: string | null; from: string | null; to: string | null }[] }
export interface SwapPerson { staff_id: number; staff_no: string; name: string }
export interface SwapDay { day: string; mine: SwapHas; theirs: SwapHas }
export interface Swap {
  id: number; status: string; schedule_name: string; job_label: string; asker: SwapPerson; other: SwapPerson; days: SwapDay[];
  reason: string | null; answer_note: string | null; decide_note: string | null; decided_by_name: string | null;
  created_at: string; answered_at: string | null; decided_at: string | null; side: 'ASKER' | 'OTHER' | 'MANAGER';
  can: { answer: boolean; cancel: boolean; decide: boolean };
}
export interface MySwaps {
  today: string; window_days: number; linked: boolean; my_days: (SwapHas & { day: string; busy: boolean })[];
  swaps: Swap[]; to_approve: Swap[]; decided: Swap[]; to_answer: number; approver: boolean;
}
export interface SwapOptions { day: string; colleagues: (SwapHas & SwapPerson & { job_label: string })[]; second_days: SwapDay[] }

type Say = (s: string) => string;

/** What a person has on a day: "Evening 17:00–23:30 · Olaya", two shifts joined with +, or "Day off". */
export function hasText(o: SwapHas, t: Say): string {
  if (o.off || !o.shifts.length) return t('Day off');
  return o.shifts.map((x) => `${t(SC_KIND[x.kind] ?? x.label)}${x.from && x.to ? ` ${x.from}–${x.to}` : ''}${x.place ? ` · ${x.place}` : ''}`).join(' + ');
}

/** A swap from the reader's side: the colleague who was asked sees the two columns the other way round. */
export function mySide(w: Pick<Swap, 'side' | 'days'>): { day: string; have: SwapHas; get: SwapHas }[] {
  return w.days.map((d) => (w.side === 'OTHER' ? { day: d.day, have: d.theirs, get: d.mine } : { day: d.day, have: d.mine, get: d.theirs }));
}

/** The person on the other side of my swap. */
export const swapWith = (w: Pick<Swap, 'side' | 'asker' | 'other'>): SwapPerson => (w.side === 'OTHER' ? w.asker : w.other);

/** What was written along the way: the reason, the colleague's note, the manager's note. */
export const swapNotes = (w: Pick<Swap, 'reason' | 'answer_note' | 'decide_note'>): string[] => [w.reason, w.answer_note, w.decide_note].filter((x): x is string => !!x);

/** The days I can still ask a swap for: on a schedule and with no swap already waiting. */
export const freeDays = (r: Pick<MySwaps, 'my_days'>) => r.my_days.filter((d) => !d.busy);

/** The choices of the "day in return" step; the first one is "none". */
export function returnChoices(o: Pick<SwapOptions, 'second_days'>, t: Say): { value: string; label: string; sub?: string }[] {
  return [{ value: 'none', label: t('No day in return') }, ...o.second_days.map((d) => ({ value: d.day, label: fmtDate(d.day), sub: `${t('You')}: ${hasText(d.mine, t)} · ${t('Colleague')}: ${hasText(d.theirs, t)}` }))];
}

/** The body of the request the server takes. */
export function askBody(day: string, colleague: string, day2: string | undefined, reason: string | undefined) {
  return { day, with_staff_id: Number(colleague), day2: day2 && day2 !== 'none' ? day2 : undefined, reason: reason?.trim() || undefined };
}
