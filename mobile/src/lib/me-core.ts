// "Me", native (the website's public/hr.js self-service screens): attendance, leave, payslips, advances, letters and
// documents. Shapes of the /api/hr/* answers, the status words, and small pure helpers that are tested.
import type { DayView } from './clock-core';
import type { Lang } from './i18n';

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold' | 'violet' | 'navy' | 'teal';

// HR_ST in public/hr.js, with the website's badge colours.
export const HR_ST: Record<string, [string, Tone]> = {
  MANAGER: ['With the manager', 'info'], HR: ['With HR', 'gold'], CFO: ['With the CFO', 'gold'], APPROVED: ['Approved', 'ok'], REFUSED: ['Refused', 'bad'],
  CANCELLED: ['Cancelled', 'plain'], DRAFT: ['Draft', 'plain'], CHECKED: ['With the CFO', 'info'], PAID: ['Paid', 'ok'], PENDING: ['Waiting for HR', 'info'],
  ACTIVE: ['In the file', 'ok'], REPLACED: ['Replaced', 'plain'], REMOVED: ['Removed', 'plain'],
  // a shift swap
  ASKED: ['Waiting for the colleague', 'info'], YOUR_ANSWER: ['Waiting for your answer', 'info'], ACCEPTED: ['With the manager', 'info'], COLLEAGUE_NO: ['Refused by the colleague', 'bad'], REJECTED: ['Refused by the manager', 'bad'], EXPIRED: ['Swap expired', 'bad'],
};
export const hrStatus = (s: string): [string, Tone] => HR_ST[s] ?? [s, 'plain'];

export const LETTER_KIND: Record<string, string> = { SALARY: 'Salary certificate', EMPLOYMENT: 'Employment letter', EXPERIENCE: 'Experience letter' };
export const DOC_KIND: Record<string, string> = { ID: 'National ID', IQAMA: 'Iqama', PASSPORT: 'Passport', CONTRACT: 'Contract', HEALTH: 'Health certificate', LICENCE: 'Driving licence', QUALIFICATION: 'Qualification', OTHER: 'Other' };
export const STEP_WORD: Record<string, string> = { ASK: 'Asked', MANAGER: 'Manager', HR: 'HR', CFO: 'CFO' };
export const DECISION_WORD: Record<string, string> = { ASKED: 'Asked', APPROVED: 'Approved', REFUSED: 'Refused', CANCELLED: 'Cancelled' };

const MONTHS: Record<Lang, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
};
// "December 2026" / "ديسمبر 2026" (Gregorian, Latin digits, as the website writes it).
export function monthName(ym: string, lang: Lang = 'en'): string {
  const m = /^(\d{4})-(\d{2})/.exec(ym);
  return m ? `${MONTHS[lang][Number(m[2]) - 1]} ${m[1]}` : ym;
}
export function prevMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
export function nextMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

// Halalas as SAR with two decimals and thousands commas (the website's sar()).
export function sar(h: number | null | undefined): string {
  if (h == null) return '—';
  const neg = h < 0;
  const [i, d] = (Math.abs(h) / 100).toFixed(2).split('.');
  return `${neg ? '-' : ''}${i.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${d}`;
}

// ── shapes ──
export interface Attendance {
  staff: { id: number; name: string; staff_no: string; photo_at?: string | null }; month: string; closed: boolean;
  totals: { worked_min: number; late_days: number; late_min: number; absent_days: number; missing_punch: number; leave_days: number; overtime_min: number };
  days: (DayView & { leave: { id: number; type: string; code: string } | null })[];
}
export interface Punch { id: number; time: string; kind: 'IN' | 'OUT'; source: string; sent_late?: boolean; distance_m: number | null; flags: string | null; void_at: string | null; void_reason: string | null; has_selfie: boolean }
export interface LeaveBalance {
  type: { id: number; name: string; needs_doc?: boolean | number };
  known: boolean; note?: string; per?: string; balance?: number; available?: number; over_carry?: number; pending?: number; limit?: number; max_days?: number; used_before?: boolean;
}
export interface LeaveRequest { id: number; type_name: string | null; start_date: string; end_date: string; days: number; status: string }
export interface MyLeave { staff: { id: number; name: string }; balances: LeaveBalance[]; requests: LeaveRequest[] }
export interface PayslipRow { run_id: number; month: string; net_h: number; status: string; paid_date: string | null }
export interface Payslip {
  month: string; company: string; company_ar?: string | null;
  person: { name: string; staff_no: string; job_title?: string | null; place?: string | null; id_number?: string | null; iban?: string | null };
  line: { basic_h: number; allowances_h: number; overtime_h: number; additions_h: number; gross_h: number; absence_h: number; late_h: number; sick_h: number; other_ded_h: number; gosi_emp_h: number; advance_h: number; net_h: number;
    detail: { paid_days: number; overtime_min: number; absent_days: number; unpaid_days: number; late_min: number; items?: { kind: 'ADD' | 'DED'; amount_h: number; reason: string }[] } };
}
export interface HrRequestRow { id: number; kind: string; label: string; status: string; created_at: string; data: Record<string, unknown> }
export interface HrRequest extends HrRequestRow {
  name: string; reason: string | null; place: string | null; created_by_name: string | null;
  letter: { id: number; ref_no: string } | null;
  leave: { balance: { available?: number } | null; after: number | null; team_away: { name: string; start_date: string; end_date: string }[]; warning: string | null } | null;
  steps: { at: string; by_name: string; step: string; decision: string; note: string | null; data?: { minutes_ok?: number } }[];
  can: { cancel: boolean; decide: boolean };
}
export interface MyAdvances { advances: { amount_h: number; months: number; paid_date: string | null; left_h: number }[]; requests: (HrRequestRow & { data: { amount_h: number } })[] }
export interface MyLetters { requests: (HrRequestRow & { data: { kind: string } })[]; letters: { id: number; title: string; ref_no: string; issued_at: string }[] }
export interface MyDoc { label: string; kind: string; expiry_date: string | null; alert: 'EXPIRED' | 'SOON' | null; status: string }
export interface Letter { title: string; ref_no: string; date: string; lang: 'en' | 'ar'; company: string; body: string; signatory: string | null; issued_by_name: string | null }

// What one leave balance says, as a phrase with its numbers (the website's bal()).
export function balancePhrase(b: LeaveBalance): { phrase: string; vars: Record<string, string | number> } {
  if (!b.known) return { phrase: b.note || '', vars: {} };
  if (b.per === 'YEAR' && b.balance !== undefined) {
    return b.pending ? { phrase: '{n} available · {p} waiting', vars: { n: b.available ?? 0, p: b.pending } } : { phrase: '{n} available', vars: { n: b.available ?? 0 } };
  }
  if (b.limit) return { phrase: '{n} of {l} left this service year', vars: { n: b.available ?? 0, l: b.limit } };
  if (b.max_days) return { phrase: b.used_before ? 'Up to {n} days · already taken' : 'Up to {n} days', vars: { n: b.max_days } };
  return { phrase: 'As agreed', vars: {} };
}

// One line that says what a request is about (the website's REQ_WHAT), as a phrase with values.
export function requestWhat(x: { kind: string; data: Record<string, unknown> }): { phrase: string; vars: Record<string, string | number> } {
  const d = x.data as Record<string, string | number | undefined>;
  const date = (v: unknown) => (typeof v === 'string' ? v.replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$3/$2/$1') : '');
  const hm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  switch (x.kind) {
    case 'LEAVE': return { phrase: '{type} · {from} – {to} ({n})', vars: { type: String(d.type_name ?? ''), from: date(d.start_date), to: date(d.end_date), n: Number(d.days ?? 0) } };
    case 'FIX': return { phrase: [d.in_time ? '{day} in {in}' : '{day}', d.out_time ? ' out {out}' : ''].join(''), vars: { day: date(d.day), in: String(d.in_time ?? ''), out: String(d.out_time ?? '') } };
    case 'OVERTIME': return { phrase: '{day} · {t}', vars: { day: date(d.day), t: hm(Number(d.minutes_ok ?? d.minutes ?? 0)) } };
    case 'ADVANCE': return { phrase: 'SAR {a} / {m} months', vars: { a: sar(Number(d.amount_h ?? 0)), m: Number(d.months ?? 0) } };
    case 'LETTER': return { phrase: LETTER_KIND[String(d.kind)] ?? '', vars: {} };
    default: return { phrase: '', vars: {} };
  }
}

// Payslip rows: [words, halalas, minus], only the ones with an amount.
export function payslipRows(l: Payslip['line']): { earn: [string, number, Record<string, string | number>?][]; ded: [string, number, Record<string, string | number>?][] } {
  const d = l.detail;
  const hm = (m: number) => (m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : '—');
  const earn: [string, number, Record<string, string | number>?][] = [['Basic', l.basic_h], ['Allowances', l.allowances_h], ['Overtime ({t})', l.overtime_h, { t: hm(d.overtime_min) }], ['Additions', l.additions_h]];
  const ded: [string, number, Record<string, string | number>?][] = [['Absence and unpaid leave ({n} days)', l.absence_h, { n: d.absent_days + d.unpaid_days }], ['Lateness ({n} min)', l.late_h, { n: d.late_min }],
    ['Sick leave at reduced pay', l.sick_h], ['Other deductions', l.other_ded_h], ['GOSI', l.gosi_emp_h], ['Advance repayment', l.advance_h]];
  return { earn: earn.filter(([, h]) => h), ded: ded.filter(([, h]) => h) };
}

// A picked file ready for the server: a data URL of an allowed type, not too big.
export const MAX_UPLOAD = 5e6; // the server's limit (src/hr.js, src/hrtime.js)
export function fileProblem(dataUrl: string): string | null {
  const m = /^data:(application\/pdf|image\/jpeg|image\/png);base64,/.exec(dataUrl);
  if (!m) return 'Choose a PDF, JPEG or PNG file.';
  if ((dataUrl.length - m[0].length) * 0.75 > MAX_UPLOAD) return 'The file is too large (at most 5 MB)';
  return null;
}

// Minutes as h:mm, or a dash for none (the website's hrMins).
export const hmmOrDash = (m: number | null | undefined) => (m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : '—');
