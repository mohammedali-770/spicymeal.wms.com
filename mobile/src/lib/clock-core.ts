// Clocking in and out: the shapes of /api/hr/me/today and /api/hr/me/punch (spicymeal-wms/src/hrtime.js),
// the day's status words (DAY_ST in public/hr.js), and server messages turned into phrases the app can translate.
// Pure logic, so it can be tested without a phone.
import type { Tick } from './real-time';

export interface DayShift { kind?: string; label: string; from: string | null; to: string | null; place: string | null }
export interface DayView {
  day: string; scheduled: boolean; shift: DayShift | null; in: string | null; out: string | null;
  worked_min: number; late_min: number; early_min: number; extra_min: number; status: string[];
  leave: { id: number; type: string; code: string } | null; holiday: string | null; flags: string[]; punches: number;
}
export interface MyToday {
  staff: { id: number; name: string };
  today: DayView;
  clocked_in: { since: string; day: string } | null;
  sites: { lat: number; lng: number; radius_m: number }[];
  geo_free: boolean;
  device: 'APPROVED' | 'PENDING' | 'REFUSED' | 'REPLACED' | null;
  next: { day: string; shift: DayShift | null; off: boolean; holiday: string | null }[];
}
export interface PunchResult { id: number; kind: 'IN' | 'OUT'; at: string; day: string; flags: string[]; distance_m: number | null; today: DayView }

export type StatusTone = 'ok' | 'warn' | 'bad' | 'info' | 'plain' | 'violet';
// Same words and colours as the website's day badges.
export const DAY_STATUS: Record<string, [string, StatusTone]> = {
  ON_TIME: ['On time', 'ok'], LATE: ['Late', 'warn'], LEFT_EARLY: ['Left early', 'warn'], EXTRA: ['Extra time', 'info'],
  ABSENT: ['Absent', 'bad'], MISSING_PUNCH: ['Missing punch', 'bad'], LEAVE: ['On leave', 'info'], HOLIDAY: ['Public holiday', 'plain'],
  DAY_OFF: ['Day off', 'plain'], NOT_SCHEDULED: ['Not scheduled', 'plain'], IN_NOW: ['In now', 'ok'], NOT_IN_YET: ['Not in yet', 'warn'],
  UPCOMING: ['Shift later', 'plain'], DAY_OFF_WORKED: ['Worked on a day off', 'info'], HOLIDAY_WORKED: ['Worked on a holiday', 'info'],
  NO_TIMES: ['Shift times not set', 'plain'], SENT_LATE: ['Sent late (offline)', 'warn'],
};
export const statusOf = (k: string): [string, StatusTone] => DAY_STATUS[k] ?? [k, 'plain'];

// What the shift line under the date says.
export function shiftLine(d: Pick<DayView, 'shift' | 'leave' | 'holiday' | 'scheduled'>): { phrase: string; vars: Record<string, string> } {
  if (d.shift) {
    const times = d.shift.from || d.shift.to ? `${d.shift.from ?? ''}–${d.shift.to ?? ''}` : '';
    return { phrase: d.shift.place ? '{label} {times} · {place}' : '{label} {times}', vars: { label: d.shift.label, times, place: d.shift.place ?? '' } };
  }
  if (d.leave) return { phrase: 'On leave: {type}', vars: { type: d.leave.type || '' } };
  if (d.holiday) return { phrase: '{name}', vars: { name: d.holiday } };
  return { phrase: d.scheduled ? 'Day off' : 'No shift recorded for today', vars: {} };
}

// Minutes as h:mm, like the website's hrMins.
export const hmm = (m: number) => (m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : '—');

export interface PunchInput {
  kind: 'IN' | 'OUT'; lat: number; lng: number; accuracy: number | null; mocked?: boolean;
  selfie: string; deviceKey: string; deviceLabel: string; now: Date; pressed: Tick | null;
}
// The body the server expects. The server sets the time itself; device_time is only kept for HR to look at. A punch that
// waits for a signal also carries `pressed`, the phone's count at the press, which sendBody (real-time.ts) turns into how long it waited.
export function punchBody(p: PunchInput, offline = false) {
  return {
    kind: p.kind, lat: p.lat, lng: p.lng, accuracy: p.accuracy == null ? null : Math.round(p.accuracy), ...(p.mocked ? { mocked: true } : {}),
    selfie: p.selfie.startsWith('data:') ? p.selfie : `data:image/jpeg;base64,${p.selfie}`,
    device_key: p.deviceKey, device_label: p.deviceLabel, device_time: p.now.toISOString(), ...(offline ? { offline: true, pressed: p.pressed } : {}),
  };
}

// A new phone key: 36 hex characters, inside the server's 16–64 [A-Za-z0-9_-] rule.
export const newDeviceKey = (bytes: Uint8Array) => Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');
export const validDeviceKey = (k: string | null | undefined): k is string => !!k && /^[A-Za-z0-9_-]{16,64}$/.test(k);

// Server messages with numbers or times in them, as a phrase with its values so Arabic can be shown.
export function messagePhrase(msg: string): { phrase: string; vars: Record<string, string> } {
  let m = /^You are about (\d+) m from your workplace\. Clock in within (\d+) m, or ask your manager for a manual punch with the reason\.$/.exec(msg);
  if (m) return { phrase: 'You are about {d} m from your workplace. Clock in within {r} m, or ask your manager for a manual punch with the reason.', vars: { d: m[1], r: m[2] } };
  m = /^You are already clocked in since (.+)\. Clock out first\.$/.exec(msg);
  if (m) return { phrase: 'You are already clocked in since {t}. Clock out first.', vars: { t: m[1] } };
  m = /^Attendance for (\d{4}-\d{2}) is closed by HR\. Ask HR to reopen it first\.$/.exec(msg);
  if (m) return { phrase: 'Attendance for {m} is closed by HR. Ask HR to reopen it first.', vars: { m: m[1] } };
  return { phrase: msg, vars: {} };
}

// Whether the person is clocked in, counting punches still waiting on the phone for a signal: after an offline
// Clock in, the button must offer Clock out even though the saved answer from the server predates it.
export function inNowWith(serverIn: boolean, pending: { path: string; body?: unknown }[]): boolean {
  const last = pending.filter((a) => a.path === '/api/hr/me/punch').at(-1)?.body as { kind?: string } | undefined;
  return last?.kind ? last.kind === 'IN' : serverIn;
}
