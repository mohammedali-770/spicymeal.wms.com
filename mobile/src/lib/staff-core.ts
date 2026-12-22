// Staff, native (the website's #/staff screens, administrator only): the staff list, each person with their scheduling
// facts, adding and editing people, marking who has left, the facts check, and importing the owner's staff file.
// Pure functions only, so node can test them without a phone.
import type { NativeRoute } from './orders-core';

export const STAFF_SEE = ['ADMIN'];

// Website links that open these screens natively. Workplaces, rules and schedules come in their own step.
export function staffRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!STAFF_SEE.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  if (path === '#/staff') return { pathname: '/staff', params };
  if (path === '#/staff/new') return { pathname: '/staff/edit', params: {} };
  if (path === '#/staff/check') return { pathname: '/staff/check', params: {} };
  if (path === '#/staff/import') return { pathname: '/staff/import', params: {} };
  if (path === '#/staff/imports') return { pathname: '/staff/imports', params: {} };
  const m = /^#\/staff\/(\d+)(\/edit|\/facts)?$/.exec(path);
  if (m) return m[2] === '/edit' ? { pathname: '/staff/edit', params: { id: m[1] } } : m[2] === '/facts' ? { pathname: '/staff/facts', params: { id: m[1] } } : { pathname: '/staff/[id]', params: { id: m[1] } };
  return null;
}

export const SF_SCHED: Record<string, string> = { SCHEDULED: 'On the schedule', OFFICE: 'Not on branch schedules', LEAVE: 'On leave' };
export const SF_ROLE: Record<string, string> = { CASHIER: 'Cashier', SUPPORT: 'Support services', KITCHEN: 'Kitchen', DRIVER: 'Delivery driver', AGENT: 'Call center agent', SUPERVISOR: 'Supervisor', OFFICE: 'Office' };
export const SF_SHIFT: Record<string, string> = { DAY: 'Day shift', EVENING: 'Evening', FULL: 'Full day' };
export const SF_RELIEF: Record<string, string> = { NO: 'No, own shift only', YES: 'Yes, as relief', ONLY: 'Relief only (no fixed branch)' };
export const SF_NEVER: Record<string, string> = { D: 'Day shift', N: 'Evening' };
export const SF_DAY: Record<string, string> = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
export const STAFF_STATUS: [string, string][] = [['', 'Working now'], ['left', 'Has left'], ['all', 'Everyone']];
export const IMPORT_OUT: Record<string, [string, 'ok' | 'info' | 'plain' | 'bad']> = { CREATED: ['New', 'ok'], UPDATED: ['Will change', 'info'], UNCHANGED: ['No change', 'plain'], REJECTED: ['Not imported', 'bad'] };

// ── shapes (GET /api/staff/*) ──
export interface StaffRow { id: number; staff_no: string; name: string; name_en: string | null; job_title: string | null; department: string | null; branch_id: number | null;
  workplace: string | null; status: 'ACTIVE' | 'LEFT'; left_on: string | null; left_reason: string | null; note: string | null; place: string | null }
export interface Named { name: string | null; n: number }
export interface StaffList { staff: StaffRow[]; summary: { total: number; active: number; left: number; by_place: Named[]; by_job: Named[]; last_import: { file_name: string; imported_at: string; by_name: string } | null };
  options: { jobs: string[]; departments: string[]; places: { value: string; label: string }[] } }
export interface PlaceRef { ref: string; label: string; shift?: string }
export interface Facts { scheduling: string | null; status_note: string | null; roles: string[]; shifts: string[]; daily_hours: number | null; day_off: string | null; cannot_days: string[];
  relief: string | null; cover_rank: number | null; never: PlaceRef[]; note: string | null; checked: number | boolean; recorded: boolean; pref: PlaceRef[]; cover: PlaceRef[] }
export interface Change { field: string; from: string | null; to: string | null }
export interface Person extends StaffRow { facts: Facts; history: { at: string; summary: string; details: { changes?: Change[]; reason?: string } | null; by_name: string | null }[] }
export interface StaffOptions { branches: { id: number; branch_name: string; active: number | boolean }[]; jobs: string[]; departments: string[]; workplaces: string[] }
export interface FactsPage { staff: { id: number; staff_no: string; name: string; status: string }; facts: Facts; options: { places: { ref: string; label: string; branch: boolean; active: boolean }[] } }
export interface CheckItem { staff_id: number; staff_no: string; name: string; place: string | null; kind: string; missing?: string[]; day?: string }
export interface CheckPlace { ref?: string; label?: string; kind: string; missing?: string[]; rank?: number; names?: string[] }
export interface FactsCheck { summary: { active: number; recorded: number; confirmed: number; scheduled: number; not_recorded: number; open_questions: number }; items: CheckItem[]; places: CheckPlace[] }
export interface StaffImportRow { row_number: number; staff_no: string; name: string; outcome: string; errors: string[]; changes: Change[]; left?: boolean; job_title?: string; department?: string; place?: string; pending?: boolean }
export interface StaffImportCheck { summary: { created: number; updated: number; unchanged: number; rejected: number; not_in_file: number }; rows: StaffImportRow[];
  unknown_places: { key: string; name: string; rows: number }[]; branches: { id: number; branch_name: string }[] }
export interface StaffImportLog { id: number; file_name: string; total_rows: number; created_count: number; updated_count: number; unchanged_count: number; rejected_count: number; imported_at: string; by_name: string }

/** Why the facts check lists a person: a phrase and its words to fill in (translated by the screen). */
export function checkWhy(i: CheckItem): { text: string; day?: string; missing?: string[] } {
  switch (i.kind) {
    case 'MISSING': return { text: 'Not recorded yet', missing: i.missing ?? [] };
    case 'OFF_ON_BLOCKED_DAY': return { text: 'The day off is {day}, a day the rules say nobody takes off.', day: SF_DAY[i.day ?? ''] ?? i.day };
    case 'OFF_ALSO_CANNOT': return { text: 'The day off is also listed as a day they cannot work ({day}).', day: SF_DAY[i.day ?? ''] ?? i.day };
    case 'DAY_AT_EVENING_BRANCH': return { text: 'Allowed a day or full-day shift, but the workplace has evening shifts only and no other branch is listed.' };
    case 'SUPPORT_NO_BRANCHES': return { text: 'Support services, but no branches are listed for them.' };
    default: return { text: 'Relief only, but no branches are listed for them.' };
  }
}

/** A list of codes in words, joined with the right comma for the language. */
export const listOf = (codes: string[] | null | undefined, map: Record<string, string>, t: (s: string) => string, lang: string) =>
  (codes ?? []).map((x) => t(map[x] ?? x)).join(lang === 'ar' ? '، ' : ', ');

/** Adds or removes one value from a multiple choice, keeping the order of the options. */
export function toggle(list: string[], v: string, order: string[]): string[] {
  const on = list.includes(v);
  const next = on ? list.filter((x) => x !== v) : [...list, v];
  return order.filter((x) => next.includes(x));
}

/** The facts as the server takes them (PUT /api/staff/:id/facts). Empty stays "not recorded". */
export interface FactsForm { scheduling: string; status_note: string; daily_hours: string; day_off: string; relief: string; cover_rank: string; note: string; checked: boolean;
  roles: string[]; shifts: string[]; cannot_days: string[]; cover: string[]; never: string[]; pref: string[] }
export function factsForm(f: Facts): FactsForm {
  return { scheduling: f.scheduling ?? '', status_note: f.status_note ?? '', daily_hours: f.daily_hours == null ? '' : String(f.daily_hours), day_off: f.day_off ?? '', relief: f.relief ?? '',
    cover_rank: f.cover_rank == null ? '' : String(f.cover_rank), note: f.note ?? '', checked: !!f.checked, roles: [...f.roles], shifts: [...f.shifts], cannot_days: [...f.cannot_days],
    cover: f.cover.map((x) => x.ref), never: f.never.map((x) => `${x.ref}|${x.shift}`), pref: f.pref.map((x) => x.ref) };
}
export const factsBody = (v: FactsForm) => ({ ...v, daily_hours: v.daily_hours.replace(',', '.').trim(), cover_rank: v.cover_rank.trim(), pref: v.pref.filter(Boolean) });
export const sameForm = (a: FactsForm, b: FactsForm) => JSON.stringify(a) === JSON.stringify(b);

/** The owner's staff file: a list of people under any of the names the website accepts. */
export function staffRows(data: unknown): Record<string, unknown>[] {
  const d = data as Record<string, unknown> | unknown[] | null;
  const list = Array.isArray(d) ? d : d && typeof d === 'object' ? (Array.isArray(d.people) ? d.people : Array.isArray(d.staff) ? d.staff : [d]) : null;
  if (!list) throw new Error('This file is not a staff list');
  const pick = (o: Record<string, unknown>, keys: string[]) => { for (const k of keys) if (o[k] != null && String(o[k]).trim() !== '') return o[k]; return ''; };
  return (list as unknown[]).map((x) => {
    if (!x || typeof x !== 'object') return x as Record<string, unknown>;
    const o = x as Record<string, unknown>;
    return { staff_no: pick(o, ['staff_no', 'no', 'number', 'employee_no']), name: pick(o, ['name', 'n', 'a', 'name_ar']), name_en: pick(o, ['name_en']),
      job_title: pick(o, ['job_title', 'job', 'j']), location: pick(o, ['location', 'workplace', 'branch', 'l']), department: pick(o, ['department', 'd']) };
  });
}

/** Today in Riyadh, for "last day". */
export const riyadhToday = (now = new Date()) => new Date(now.getTime() + 3 * 3600e3).toISOString().slice(0, 10);

/** UTF-8 bytes to text (a phone has no FileReader for the picked file). */
export function utf8(u8: Uint8Array): string {
  let s = '', i = 0;
  while (i < u8.length) {
    const a = u8[i++];
    let c = a;
    if (a >= 0xf0) { c = ((a & 7) << 18) | ((u8[i++] & 63) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63); }
    else if (a >= 0xe0) { c = ((a & 15) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63); }
    else if (a >= 0xc0) { c = ((a & 31) << 6) | (u8[i++] & 63); }
    s += String.fromCodePoint(c);
  }
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}
