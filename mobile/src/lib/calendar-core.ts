// The shared calendar: the shapes of /api/calendar (spicymeal-wms/src/calendar.js) and the rules of the website's
// CalendarPage (public/comms.js): weeks start on Sunday, an entry over several days shows on each of them, and
// requests with a due date show as read-only items. Pure logic, so it can be tested without a phone.

export interface CalItem {
  id?: number; request_id?: number; title: string; start: string; end: string; all_day: boolean; location?: string | null;
  color: string | null; visibility?: 'PRIVATE' | 'PEOPLE' | 'EVERYONE'; repeat?: string; owner_id?: number; owner_name?: string;
  mine: boolean; can_edit?: boolean; my_response?: 'YES' | 'NO' | 'MAYBE' | 'INVITED' | null; invited?: number; done?: boolean; late?: boolean;
}
export interface CalRange { from: string; to: string; items: CalItem[]; today: string; people: { id: number; name: string; job: string }[] }
export interface CalEvent {
  id: number; title: string; all_day: boolean; starts_at: string; ends_at: string; location: string | null; notes: string | null;
  visibility: 'PRIVATE' | 'PEOPLE' | 'EVERYONE'; share_label: string | null; repeat: string; repeat_until: string | null;
  remind_minutes: number | null; color: string | null; owner_id: number; owner_name: string; can_edit: boolean; my_response: string | null;
}
export interface CalDetail { event: CalEvent; invites: { user_id: number; response: 'YES' | 'NO' | 'MAYBE' | 'INVITED'; name: string }[] }

// The website's colours, in the app's brand where it has its own red.
export const CAL_COLORS: Record<string, string> = { red: '#81494c', gold: '#d9a032', green: '#15803d', blue: '#1d4ed8', purple: '#7c3aed', teal: '#0f766e', gray: '#6b7280', request: '#b45309' };
export const colorOf = (i: Pick<CalItem, 'color' | 'mine' | 'request_id'>) => (i.request_id ? CAL_COLORS.request : CAL_COLORS[i.color ?? ''] ?? (i.mine ? CAL_COLORS.red : CAL_COLORS.blue));
export const VIS_LABEL: Record<string, [string, string]> = { PRIVATE: ['lock-closed', 'Only me'], PEOPLE: ['people', 'Chosen people'], EVERYONE: ['globe', 'Everyone'] };
export const VIS_HINT: Record<string, string> = { PRIVATE: 'Only you see it.', PEOPLE: 'The people you choose see it and are asked if they are coming.', EVERYONE: 'Everyone who uses the system sees it — for company events and holidays.' };
export const REPEAT_LABEL: [string, string][] = [['NONE', 'Does not repeat'], ['DAILY', 'Every day'], ['WEEKLY', 'Every week'], ['MONTHLY', 'Every month'], ['YEARLY', 'Every year']];
export const REMIND_LABEL: [string, string][] = [['', 'No reminder'], ['0', 'When it starts'], ['5', '5 minutes before'], ['10', '10 minutes before'], ['15', '15 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['120', '2 hours before'], ['1440', '1 day before']];
export const RESP_LABEL: Record<string, string> = { YES: 'Going', MAYBE: 'Maybe', NO: 'Not going', INVITED: 'Not answered yet' };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const dowOf = (ymd: string) => new Date(`${ymd}T00:00:00Z`).getUTCDay();
export function addMonths(ymd: string, n: number) { const d = new Date(`${ymd.slice(0, 8)}01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); }

// The six weeks shown for the month of `day`, Sunday first (from–to as the server is asked).
export function monthGrid(day: string): { from: string; to: string; days: string[] } {
  const first = `${day.slice(0, 8)}01`;
  const from = addDays(first, -dowOf(first));
  const days = Array.from({ length: 42 }, (_, k) => addDays(from, k));
  return { from, to: days[41], days };
}

// What happens on each day: an entry over several days is on each of them (at most 32).
export function byDay(items: CalItem[], from: string, to: string): Map<string, CalItem[]> {
  const out = new Map<string, CalItem[]>();
  for (const i of items) {
    const s = i.start.slice(0, 10), e = (i.end || i.start).slice(0, 10);
    for (let k = s, n = 0; k <= e && n < 32; k = addDays(k, 1), n++) {
      if (k < from || k > to) continue;
      if (!out.has(k)) out.set(k, []);
      out.get(k)!.push(i);
    }
  }
  return out;
}

// 08:00–09:00, or "All day".
export function timeOf(i: Pick<CalItem, 'all_day' | 'start' | 'end'>): string | null {
  if (i.all_day) return null;
  const same = i.end && i.end.slice(0, 10) === i.start.slice(0, 10);
  return `${i.start.slice(11, 16)}${same ? `–${i.end.slice(11, 16)}` : ''}`;
}

// Default times for a new entry: the next full hour today, otherwise 09:00, for one hour.
export function defaults(day: string, today: string, nowHour: number) {
  const h0 = day === today ? Math.min(23, nowHour + 1) : 9;
  const t0 = `${String(h0).padStart(2, '0')}:00`;
  const t1 = h0 === 23 ? '23:59' : `${String(h0 + 1).padStart(2, '0')}:00`;
  return { d0: day, t0, d1: day, t1 };
}

export interface EventForm {
  title: string; all_day: boolean; d0: string; t0: string; d1: string; t1: string; location: string; notes: string;
  visibility: 'PRIVATE' | 'PEOPLE' | 'EVERYONE'; share: unknown[]; repeat: string; repeat_until: string; remind: string; color: string;
}
// The body the server's clean() reads.
export function eventBody(f: EventForm) {
  return {
    title: f.title, all_day: f.all_day,
    starts_at: f.all_day ? f.d0 : `${f.d0}T${f.t0 || '00:00'}`, ends_at: f.all_day ? f.d1 : `${f.d1}T${f.t1 || f.t0 || '00:00'}`,
    location: f.location, notes: f.notes, visibility: f.visibility, share: f.visibility === 'PEOPLE' ? f.share : [],
    repeat: f.repeat, repeat_until: f.repeat === 'NONE' ? null : f.repeat_until || null, remind_minutes: f.remind, color: f.color,
  };
}
export function formFrom(e: CalEvent): Omit<EventForm, 'share'> {
  return {
    title: e.title, all_day: e.all_day, d0: e.starts_at.slice(0, 10), t0: e.starts_at.slice(11, 16), d1: e.ends_at.slice(0, 10), t1: e.ends_at.slice(11, 16),
    location: e.location ?? '', notes: e.notes ?? '', visibility: e.visibility, repeat: e.repeat, repeat_until: e.repeat_until ?? '',
    remind: e.remind_minutes == null ? '' : String(e.remind_minutes), color: e.color ?? 'red',
  };
}
