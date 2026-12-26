// Talks to the SpicyMeal server's JSON API, signed in with the app's token ("Authorization: Bearer").
import Constants from 'expo-constants';
import { pressKey } from './press-key';
import { heardServer } from './real-time';
import { steadyNow } from './steady-clock';

export const API_URL: string = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl ?? 'https://portal.spicymeal.com.sa';

export class ApiError extends Error {
  // status 0 = the server could not be reached (no signal, server down)
  // data: extra fields the server sent with the refusal (for example need_code at sign-in)
  constructor(public status: number, message: string, public data: Record<string, unknown> = {}) { super(message); }
  get offline() { return this.status === 0; }
}

let token: string | null = null;
let onSignedOut: (() => void) | null = null;
export const setToken = (t: string | null) => { token = t; };
// For an <Image> that the server only shows to the signed-in person (a punch selfie).
export const authSource = (path: string) => ({ uri: API_URL + path, headers: token ? { Authorization: `Bearer ${token}` } : undefined });
// The sign-in header for a download the app fetches itself (an email's attachment).
export const authHeaders = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
// Called when the server says the session is over, so the app can return to the sign-in screen.
export const setOnSignedOut = (fn: (() => void) | null) => { onSignedOut = fn; };

// opts.headers adds headers of its own, such as the POS till's key (X-POS-Terminal). opts.keepOn401 leaves the person
// signed in on a 401: the POS gets one when the iPad's till key is no longer valid, which is not the end of the session.
export async function api<T = unknown>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown, opts: { auth?: boolean; headers?: Record<string, string>; keepOn401?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
  if (method !== 'GET') headers['Content-Type'] = 'application/json';
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  const press = method === 'GET' ? null : pressKey(method, path, body);
  if (press) headers['X-Request-Key'] = press.key;
  // no answer is given up on: the server stops at 60 seconds; a big photo needs time to go up
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), method === 'GET' ? 70e3 : 180e3);
  let res: Response, data: Record<string, unknown>;
  try {
    res = await fetch(API_URL + path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}), signal: stop.signal });
    heardServer(res.headers.get('date'), steadyNow());
    data = await res.json().catch((e) => { if (stop.signal.aborted) throw e; return {}; });
  } catch {
    throw new ApiError(0, press && opts.auth !== false ? 'No answer from the server, so it may not be saved. Check the internet and press again: it is never saved twice.' : 'Could not reach the server. Check the internet and try again.');
  } finally { clearTimeout(timer); }
  if (press && (res.status < 500 || data.error)) press.answered(data.repeat);
  if (!res.ok) {
    if (res.status === 401 && opts.auth !== false && !opts.keepOn401) onSignedOut?.();
    throw new ApiError(res.status, (data as { error?: string }).error || 'Something went wrong', data as Record<string, unknown>);
  }
  return data as T;
}

// ── shapes the server returns (see spicymeal-wms/src/server.js and services.js) ──
export type Role = 'BRANCH' | 'WAREHOUSE_MANAGER' | 'DRIVER' | 'ACCOUNTANT' | 'CFO' | 'MAINT_SUPERVISOR' | 'TECHNICIAN' | 'ADMIN' | 'HR_MANAGER' | 'EMPLOYEE';
export interface User {
  id: number; name: string; email: string; role: Role;
  must_change_password?: number | boolean; needs_authenticator?: boolean; lang?: 'en' | 'ar' | null; today?: string;
  warehouse_code?: string | null; staff_id?: number | null; team_size?: number;
  hidden_apps?: string[]; // applications the administrator keeps out of the menus
  branch_id?: number | null; branch_name?: string | null; driver_id?: number | null;
  viewing?: { id: number; name: string; place: string; role: Role }; // an administrator looking at the app as this user: nothing can be changed
}
export interface Line { item_code: string; item_name: string; item_name_ar: string | null; unit: string; quantity: number }
// One section of an order in the driver's car (frozen from the warehouse, chicken from the factory...).
export interface StopPart {
  id: number; order_id: number; section: string; order_date: string; status: string; warehouse_id: number; source_name: string; source_code: string;
  loaded_at: string | null; delivered_at: string | null; lines: Line[]; stage: 'TO_LOAD' | 'ON_THE_WAY' | 'DELIVERED';
}
// One stop: a branch on a day, with every section the car carries there (GET /api/driver/route, toStops on the server).
export interface Stop {
  branch_id: number; branch_name: string; branch_code: string; order_date: string; sequence: number;
  parts: StopPart[]; order_ids: number[]; stage: 'TO_LOAD' | 'ON_THE_WAY' | 'DELIVERED'; delivered_at: string | null;
}
export interface Pickup {
  order_date: string; warehouse_id: number; source_name: string; source_code: string;
  sections: string[]; branches: string[]; to_load: number; loaded: boolean; totals: Line[];
}
export interface DriverRoute { today: string; driver: { id: number; name: string; phone: string | null }; pickups: Pickup[]; stops: Stop[]; open_tasks: number }
export interface Task {
  id: number; title: string; details: string | null; due_date: string | null; status: 'OPEN' | 'DONE' | 'CANCELLED';
  created_at: string; created_by_name: string; done_at: string | null; done_note: string | null; overdue: number;
}
