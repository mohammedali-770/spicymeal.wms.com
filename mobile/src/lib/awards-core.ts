// Staff awards, native (the website's HrAwards and awardCards in public/hr.js): the shapes of /api/hr/awards and
// /api/awards, and small pure helpers that are tested. HR chooses the best branch and the best employee of a month;
// everyone sees the result on their first screen, without the numbers.
export type AwardKind = 'BRANCH' | 'EMPLOYEE';
export const AWARD_KIND: Record<AwardKind, string> = { BRANCH: 'Best branch', EMPLOYEE: 'Best employee' };

export interface Award {
  id: number; month: string; kind: AwardKind; branch_id: number | null; staff_id: number | null; name: string; staff_no: string | null; job_title: string | null; place_name: string | null;
  message: string | null; why: string | null; status: 'GIVEN' | 'WITHDRAWN'; given_by_name: string; given_at: string; withdrawn_by_name: string | null; withdrawn_reason: string | null;
}
export interface BranchLine { place: number; branch_id: number; name: string; score: number; lost: { waste: number; differences: number; no_count: number; checklists: number }; won: string[] }
export interface PersonLine {
  place: number; staff_id: number; staff_no: string; name: string; job_title: string | null; place_name: string | null; score: number; own: number; team: number | null; days: number;
  late_days: number; early_days: number; absent_days: number; missing_punch: number; review?: number | null; won: string[]; me: boolean;
}
export interface AwardsPage {
  month: string; months: string[]; closed: boolean; min_days: number; loses: { late: number; early: number; absent: number; missing: number };
  branch: { given: Award | null; later: boolean; rows: BranchLine[] }; employee: { given: Award | null; later: boolean; rows: PersonLine[]; left_out: { few_days: number; warned: number } };
  others: { branches: { id: number; name: string }[]; people: { id: number; staff_no: string; name: string }[] } | null; history: Award[]; can: { give: boolean };
}
/** What everyone sees. */
export interface SeenAward { kind: AwardKind; month: string; name: string; name_en: string | null; job_title: string | null; place_name: string | null; message: string | null }

type Tr = (p: string, v?: Record<string, string | number>) => string;
const join = (list: [string, number][], t: Tr) => list.filter(([, n]) => n).map(([l, n]) => `${t(l)} ${n}`).join(' · ');
/** The days that cost a person points, in words: "Late 2 · Absent 1". */
export const costDays = (p: Pick<PersonLine, 'late_days' | 'early_days' | 'absent_days' | 'missing_punch'>, t: Tr) =>
  join([['Late', p.late_days], ['Left early', p.early_days], ['Absent', p.absent_days], ['Missing punch', p.missing_punch]], t);
/** The first in the list, and whoever shares that score, needs no reason; anybody else does. */
export const needsWhy = (line: { score: number } | null, rows: { score: number }[]) => !line || line.score < rows[0].score;
/** The name in the language of the screen, when the file has both. */
export const winnerName = (a: SeenAward, lang: string) => (lang !== 'ar' && a.name_en) || a.name;
