// Staff schedules (the website's #/staff/schedules, administrator only): the shapes the server sends, the names of
// jobs and shifts, what one day of one person becomes when it is changed, and the printed sheet.
// No value imports: the node tests run this file as it is.
import type { NativeRoute } from './orders-core';

export const SC_JOB: Record<string, string> = { CASHIER: 'Cashiers', SUPPORT: 'Support services', AGENT: 'Call center' };
export const SC_JOB1: Record<string, string> = { CASHIER: 'Cashier', SUPPORT: 'Support services', AGENT: 'Call center agent' };
export const SC_KIND: Record<string, string> = { D: 'Day##shift', N: 'Evening', DN: 'Full day', SB: 'Standby', SP: 'As support' };
export const SC_FOR: Record<string, string> = { BRANCH: 'Branches', CALLCENTER: 'Call center' };
export const SC_DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const SC_DOW3 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const SC_VIEWS = ['people', 'places', 'person', 'look', 'log', 'build'] as const;
export type SchedView = (typeof SC_VIEWS)[number];

export interface SchedRow { id: number; name: string; kind: string; start_date: string; end_date: string; version: number; status: string; draft: boolean; people: number; shifts: number; updated_at: string }
export interface Shift { job: string; staff_id: number; day: string; seq: number; kind: string; place: string | null; place_label: string | null; from: string | null; to: string | null; note: string | null }
export interface SPerson { job: string; staff_id: number; staff_no: string; name: string; name_en: string | null; status: string; left_on: string | null; label: string | null; hours: number | null; hide_off: boolean }
export interface SPlace { ref: string; label: string; branch?: boolean; two_shifts: boolean | null; support_rank: number | null }
export interface Look {
  gaps: { day: string; place: string; label: string; shift: string }[]; support_open: { day: string; place: string; label: string }[]; support_places: number;
  kitchen_nights: { day: string; place: string; label: string }[]; roles_unknown: number; left: { job: string; staff_id: number; staff_no: string; day: string }[];
}
export interface SchedPage {
  schedule: { id: number; name: string; kind: string; start_date: string; end_date: string; version: number; status: string; draft: boolean; source_file: string | null; source_updated: string | null; created_at: string; created_by_name: string | null };
  days: string[]; places: SPlace[]; people: SPerson[]; shifts: Shift[]; look: Look; usual: Record<string, Record<string, [string, string]>>; jobs: string[]; kinds: Record<string, string[]>;
  options: { places: { ref: string; label: string; active: boolean }[]; staff: { id: number; staff_no: string; name: string }[] };
  build: { made_at: string; base: { id: number; name: string; version: number } | null; weeks: number; options: { day_need?: number | null; standby_days?: string[] }; report: unknown } | null;
}
export interface Said { kind: string; place?: string | null; place_label: string | null; from: string | null; to: string | null; note?: string | null }
export interface SchedChange { id: number; version: number; changed_at: string; from_file: boolean; when_text: string | null; text: string; cells: number | null; by_name: string | null;
  details: { day: string; job: string; staff_id: number; staff_no: string; before: Said[]; after: Said[]; reason: string | null } | null }

/** Website links to schedules (HR and the administrator). */
export function schedRoute(href: string, role: string | undefined): NativeRoute | null {
  if (role !== 'ADMIN' && role !== 'HR_MANAGER') return null;
  const [path, q = ''] = href.split('?');
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  if (path === '#/staff/schedules') return { pathname: '/staff/schedules', params: {} };
  if (path === '#/staff/schedules/import') return { pathname: '/staff/schedule/import', params: {} };
  if (path === '#/staff/schedules/build') return { pathname: '/staff/schedule/build', params: Object.fromEntries(['kind', 'base'].filter((k) => params[k]).map((k) => [k, params[k]])) };
  const m = /^#\/staff\/schedules\/(\d+)(\/print)?$/.exec(path);
  if (!m) return null;
  if (m[2]) return { pathname: '/staff/schedule/print', params: { id: m[1] } };
  const keep = Object.fromEntries(['view', 'job', 'person'].filter((k) => params[k]).map((k) => [k, params[k]]));
  return { pathname: '/staff/schedule/[id]', params: { id: m[1], ...keep } };
}

/** Today in Riyadh, whatever the phone's own clock zone. */
export const riyadhDay = (now = new Date()) => new Date(now.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
export const scDow = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
export const scDM = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const scWeeks = (days: string[]) => { const w: string[][] = []; for (let i = 0; i < days.length; i += 7) w.push(days.slice(i, i + 7)); return w; };
export const scKey = (job: string, staff: number | string, day: string) => `${job}|${staff}|${day}`;
export function scIndex(shifts: Shift[]) {
  const by = new Map<string, Shift[]>();
  for (const s of shifts) { const k = scKey(s.job, s.staff_id, s.day); if (!by.has(k)) by.set(k, []); by.get(k)!.push(s); }
  for (const l of by.values()) l.sort((a, b) => a.seq - b.seq);
  return by;
}
export const schedState = (s: { status: string; draft: boolean }) => (s.status === 'ARCHIVED' ? 'ARCHIVED' : s.draft ? 'DRAFT' : 'LIVE');
/** The week a day is in, or the first week. */
export const weekOf = (weeks: string[][], day: string) => Math.max(0, weeks.findIndex((w) => w.includes(day)));
export const timeOf = (s: { from: string | null; to: string | null }) => (s.from && s.to ? `${s.from}–${s.to}` : '');

/** Branches of the schedule, then any place that has shifts but is not one of them. */
export function placeRows(d: Pick<SchedPage, 'places' | 'shifts'>): SPlace[] {
  const known = new Set(d.places.map((p) => p.ref)), more = new Map<string, SPlace>();
  for (const x of d.shifts) if (x.place && !known.has(x.place) && !more.has(x.place)) more.set(x.place, { ref: x.place, label: x.place_label ?? x.place, two_shifts: null, support_rank: null });
  return [...d.places, ...more.values()];
}
/** Who works at a place on a day: day shifts first, then evenings, support, as support. */
export function atPlace(shifts: Shift[], ref: string, day: string) {
  const order: Record<string, number> = { D: 1, DN: 2, N: 3, SP: 5 }, rank = (x: Shift) => (x.job === 'SUPPORT' ? 4 : order[x.kind] ?? 9);
  return shifts.filter((x) => x.place === ref && x.day === day).sort((a, b) => rank(a) - rank(b));
}
/** Days grouped by branch, most days first (the "to look at" lists). */
export function byLabel(list: { label: string; day: string }[]): [string, string[]][] {
  const m = new Map<string, string[]>();
  for (const x of list) { if (!m.has(x.label)) m.set(x.label, []); m.get(x.label)!.push(x.day); }
  return [...m.entries()].map(([l, d]) => [l, d.sort()] as [string, string[]]).sort((a, b) => b[1].length - a[1].length);
}

/** One shift of a day being changed. kind '' = no shift (a day off, or no second shift). */
export interface DayShift { kind: string; place: string; from: string; to: string; note: string }
export const dayShift = (s?: Shift | Said): DayShift => ({ kind: s?.kind ?? '', place: s?.place ?? '', from: s?.from ?? '', to: s?.to ?? '', note: s?.note ?? '' });
/** What is sent for a day, or the problem to show. A second shift counts only when there is a first. */
export function dayBody(list: DayShift[], job: string): { shifts: { kind: string; place: string | null; from: string; to: string; note: string }[] } | { error: string } {
  const withPlace = job !== 'AGENT', out = [];
  for (const [i, s] of list.entries()) {
    if (!s.kind || (i === 1 && !list[0].kind)) continue;
    const needs = withPlace && s.kind !== 'SB';
    if (needs && !s.place) return { error: 'Choose the branch' };
    if (!s.from !== !s.to) return { error: 'A shift needs both a start and an end time' };
    out.push({ kind: s.kind, place: needs ? s.place : null, from: s.from, to: s.to, note: s.note.trim() });
  }
  if (out.length === 2 && out[0].kind === out[1].kind && out[0].place === out[1].place) return { error: 'The two shifts are the same' };
  return { shifts: out };
}
/** Support priorities typed in for each branch → the branches in order. */
export function supportOrder(list: { ref: string; rank: string }[]) {
  return list.map((x) => [x.ref, Number(x.rank)] as const).filter(([, n]) => Number.isInteger(n) && n > 0).sort((a, b) => a[1] - b[1]).map(([r]) => r);
}

// ───────────────────────── the printed sheet ─────────────────────────
export interface PrintOpts { layout: 'person' | 'place' | 'team'; job: string; times: boolean; notes: boolean; ar: boolean }
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** The whole sheet as one HTML page, like the website's print page. P translates a phrase into the sheet's language. */
export function printHtml(d: SchedPage, o: PrintOpts, P: (s: string) => string, date: (ymd: string) => string): string {
  const s = d.schedule, by = scIndex(d.shifts), weeks = scWeeks(d.days), E = esc;
  const jobs = o.job === 'all' ? d.jobs : [o.job], hidden = new Set(d.people.filter((p) => p.hide_off).map((p) => p.staff_id));
  const hideNos = d.people.filter((p) => hidden.has(p.staff_id)).map((p) => p.staff_no);
  const nameOf = (p: SPerson) => (!o.ar && p.name_en ? p.name_en : p.name);
  const note = (x: Shift) => (o.notes && x.note && !hideNos.some((n) => x.note!.includes(n)) ? `<div class="n">${E(x.note)}</div>` : '');
  const time = (x: Shift) => (o.times && x.from && x.to ? `<div class="t">${E(x.from)}–${E(x.to)}</div>` : '');
  const top = (title: string, sub: string) => `<div class="h"><div><div class="co">SpicyMeal</div><div class="s">${E(s.name)} · ${date(s.start_date)} – ${date(s.end_date)} · ${E(P('Version'))} ${s.version}${s.draft ? ` · ${E(P('Draft'))}` : ''}</div></div><div class="ti"><div class="nm">${title}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div></div>`;
  const dayHead = (w: string[], lead = false) => `<tr>${lead ? '<th></th>' : ''}${w.map((day) => `<th>${E(P(SC_DOW[scDow(day)]))}<br>${scDM(day)}</th>`).join('')}</tr>`;
  const who = (x: Shift) => { const p = d.people.find((y) => y.job === x.job && y.staff_id === x.staff_id); return p ? `<div class="w">${E(nameOf(p))} <span class="no">${E(p.staff_no)}</span>${time(x)}</div>` : ''; };
  let html = '';
  if (o.layout === 'person') {
    for (const j of jobs) for (const p of d.people.filter((x) => x.job === j)) {
      const hide = hidden.has(p.staff_id), worked = d.days.filter((day) => by.has(scKey(j, p.staff_id, day))).length;
      html += `<section>${top(`${E(nameOf(p))} <span class="no">${E(p.staff_no)}</span>`, E(P(SC_JOB1[j])))}
        ${weeks.map((w) => `<table><thead>${dayHead(w)}</thead><tbody><tr>${w.map((day) => { const l = by.get(scKey(j, p.staff_id, day)); return `<td>${l ? l.map((x) => `<div class="k k-${x.kind}"><b>${E(P(SC_KIND[x.kind]))}</b>${x.place_label ? `<div>${E(x.place_label)}</div>` : ''}${time(x)}${note(x)}</div>`).join('') : hide ? '' : `<div class="off">${E(P('Day off'))}</div>`}</td>`; }).join('')}</tr></tbody></table>`).join('')}
        <div class="f">${E(P('Working days'))}: ${worked}${hide ? '' : ` · ${E(P('Days off'))}: ${d.days.length - worked}`}</div></section>`;
    }
  } else if (o.layout === 'place') {
    for (const pl of d.places) {
      const has = (f: (x: Shift) => boolean) => d.shifts.some((x) => x.place === pl.ref && f(x));
      const rows: [string, string, (x: Shift) => boolean][] = ([['D', 'Day cashier', (x) => x.job === 'CASHIER' && (x.kind === 'D' || x.kind === 'DN')], ['N', 'Evening cashier', (x) => x.job === 'CASHIER' && (x.kind === 'N' || x.kind === 'DN')],
        ['S', 'Support services', (x) => x.job === 'SUPPORT' || x.kind === 'SP']] as [string, string, (x: Shift) => boolean][])
        .filter(([k, , f]) => (k === 'D' ? pl.two_shifts !== false || has(f) : k === 'S' ? !!pl.support_rank || has(f) : true));
      html += `<section>${top(E(pl.label), pl.two_shifts === false ? E(P('Evening only')) : pl.two_shifts ? E(P('Day and evening')) : '')}
        ${weeks.map((w) => `<table class="br"><thead>${dayHead(w, true)}</thead><tbody>${rows.map(([k, label, f]) => `<tr><th class="k k-${k}">${E(P(label))}</th>${w.map((day) => `<td>${atPlace(d.shifts, pl.ref, day).filter(f).map(who).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')}</section>`;
    }
  } else {
    for (const j of jobs) {
      const people = d.people.filter((x) => x.job === j);
      html += weeks.map((w) => `<section>${top(E(P(SC_JOB[j])), `${scDM(w[0])} – ${scDM(w[w.length - 1])}`)}<table class="br"><thead>${dayHead(w, true)}</thead><tbody>
        ${people.map((p) => `<tr><th>${E(nameOf(p))}<div class="no">${E(p.staff_no)}</div></th>${w.map((day) => { const l = by.get(scKey(j, p.staff_id, day)); return `<td>${l ? l.map((x) => `<div class="k k-${x.kind}"><b>${E(P(SC_KIND[x.kind]))}</b>${x.place_label ? ` ${E(x.place_label)}` : ''}${time(x)}</div>`).join('') : hidden.has(p.staff_id) ? '' : `<span class="off">${E(P('Off'))}</span>`}</td>`; }).join('')}</tr>`).join('')}</tbody></table></section>`).join('');
    }
  }
  const css = `@page{size:A4 landscape;margin:9mm}body{font-family:-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;font-size:10px;color:#1c1917;margin:0}
section{page-break-after:always}section:last-child{page-break-after:auto}.h{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #b91c1c;padding-bottom:6px;margin-bottom:8px}
.co{font-weight:800;font-size:14px;color:#b91c1c}.s{color:#57534e}.nm{font-size:16px;font-weight:700}.ti{text-align:end}.no{color:#78716c;font-weight:400}table{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:6px}
th,td{border:1px solid #d6d3d1;padding:3px;vertical-align:top}thead th{background:#f5f5f4}.k{border-radius:4px;padding:2px 4px;margin-bottom:2px;background:#f5f5f4}.k-D{background:#fef3c7}.k-N{background:#e0e7ff}.k-DN{background:#fde68a}
.k-SB{background:#e7e5e4}.k-SP,.k-S{background:#dcfce7}.off{color:#a8a29e}.t{color:#57534e}.n{color:#78716c;font-style:italic}.f{margin-top:6px;color:#57534e}.br th:first-child{width:16%;text-align:start}`;
  return `<!doctype html><html lang="${o.ar ? 'ar' : 'en'}" dir="${o.ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><style>${css}</style></head><body>${html || `<p>${E(P('Nothing to print.'))}</p>`}</body></html>`;
}

// ───────────────────────── loading a file and the builder ─────────────────────────
export interface SchedImportCheck {
  summary: { kind: string; start: string | null; end: string | null; days: number; version: number; jobs: { job: string; people: number; shifts: number }[]; by_kind: Record<string, number>; places: number; changes: number };
  errors: string[]; unknown_places: { key: string; name: string }[]; branches: { id: number; branch_name: string }[];
  agents: { name: string; staff_id: number | null; suggested: number | null }[]; staff: { id: number; staff_no: string; name: string }[]; name: string; ready: boolean;
}
/** Shifts in a checked file: the job totals, or else the shift kinds. */
export const importShifts = (s: SchedImportCheck['summary']) => s.jobs.reduce((a, j) => a + j.shifts, 0) || Object.values(s.by_kind).reduce((a, b) => a + b, 0);
/** Agents the server already knows or suggests are filled in; the rest wait for a choice. */
export function agentPicks(list: SchedImportCheck['agents'], cur: Record<string, number>) {
  const out: Record<string, number> = {};
  for (const a of list) { const v = cur[a.name] ?? a.staff_id; if (v != null) out[a.name] = v; }
  return out;
}

export interface BuildOptions {
  kind: string; bases: { id: number; name: string; start_date: string; end_date: string; status: string; draft: boolean; version: number }[]; base_id: number | null; start: string | null; weeks: number;
  rules: Record<string, unknown> & { has_text?: string[] }; standby_days?: string[]; day_need?: number | null; day_need_from?: string | null;
  agents?: { staff_id: number; staff_no: string; name: string; in_base: boolean; left: boolean; left_on: string | null; day_shifts_last: number | null; ticked: boolean; min_day: number | null }[];
}
export interface BuildForm { base: string; start: string; weeks: string; name: string; day_need: string; agents: Record<string, { on: boolean; min: string }>; standby: string[] }
export function buildForm(o: BuildOptions): BuildForm {
  return { base: o.base_id ? String(o.base_id) : '0', start: o.start ?? '', weeks: String(o.weeks), name: '', day_need: o.day_need != null ? String(o.day_need) : '', standby: [...(o.standby_days ?? [])],
    agents: Object.fromEntries((o.agents ?? []).map((a) => [String(a.staff_id), { on: a.ticked && !a.left, min: a.min_day != null ? String(a.min_day) : '' }])) };
}
const num = (v: string) => (v.trim() === '' ? null : Number(v));
/** What the builder is asked for (the same body checks the draft and, with confirm, saves it). */
export function buildBody(kind: string, f: BuildForm) {
  const b: Record<string, unknown> = { kind, base_id: Number(f.base) || null, start: f.start, weeks: num(f.weeks), name: f.name };
  if (kind === 'CALLCENTER') {
    b.day_need = num(f.day_need);
    b.agents = Object.entries(f.agents).filter(([, a]) => a.on).map(([id, a]) => ({ staff_id: Number(id), min_day: num(a.min) }));
  } else b.standby_days = f.standby;
  return b;
}
export interface BuildCheck {
  errors: string[]; ready: boolean; start: string; end: string; days: number; report: unknown;
  summary: { people: Record<string, number>; shifts: number; gaps: number; support_open: number; support_total: number; kitchen_nights: number } | null;
}
/** The rules the builder follows, as label and value pairs (the value is a key into a list of words, or a number). */
export const BUILD_RULES: Record<string, string[]> = { CALLCENTER: ['off_per_week', 'no_off_days', 'max_days_in_row', 'day_before_off', 'fair_day'], BRANCH: ['off_per_week', 'no_off_days', 'min_rest_hours', 'max_days_in_row', 'double', 'kw_cashier'] };
