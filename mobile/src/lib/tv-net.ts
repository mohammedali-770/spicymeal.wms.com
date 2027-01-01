// TV mode: the calls a TV makes (spicymeal-wms/src/mstv.js). The TV is not a signed-in person, so these do not go
// through api(): the TV's own key is the bearer, and a refusal never signs anybody out.
import { API_URL } from './api';
import { TvError, type TvNet } from './tv-core';
import { tvData, tvKey } from './storage';
import { EMPTY_SAVED, type TvSaved, type TvStore } from './tv-core';
import type { TvAppOffer, TvUpdateSaved } from './tv-update';

const WAIT_MS = 25e3;

async function get(url: string, headers: Record<string, string> = {}, init: RequestInit = {}): Promise<Response> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    return await fetch(url, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) }, signal: stop.signal });
  } catch {
    throw new TvError(0, 'Could not reach the server');
  } finally { clearTimeout(timer); }
}
async function erp<T>(path: string, key: string | null, query: Record<string, string> = {}, body?: unknown): Promise<T> {
  const q = new URLSearchParams(query).toString();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (key) headers.Authorization = `Bearer ${key}`;
  const res = await get(`${API_URL}${path}${q ? `?${q}` : ''}`, headers, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new TvError(res.status, typeof data.error === 'string' ? data.error : 'Something went wrong', typeof data.code === 'string' ? data.code : null);
  return data as T;
}
async function plain(url: string): Promise<Response> {
  const res = await get(url, { 'Cache-Control': 'no-cache' });
  if (!res.ok) throw new TvError(res.status, 'The storage file was refused');
  return res;
}

export const tvNet: TvNet = {
  pairStart: (info) => erp('/api/tv/pair/start', null, {}, info),
  pairCheck: (key) => erp('/api/tv/pair/check', key),
  beat: (token, q, plays) => erp('/api/tv/beat', token, q, plays ? { plays } : undefined),
  feed: (token, q) => erp('/api/tv/feed', token, q),
  links: (token, keys) => erp('/api/tv/links', token, { keys: keys.join(',') }),
  done: (token, id, r) => erp(`/api/tv/commands/${id}`, token, {}, r),
  text: async (url) => (await plain(url)).text(),
  json: async (url) => (await plain(url)).json().catch(() => null),
};

// The TV's memory. The key is kept in the keychain; a TV whose keychain does not work keeps it with the rest.
export const tvStore: TvStore = {
  async load() {
    const rest = await tvData.get<TvSaved>('state');
    if (!rest) return null;
    const token = await tvKey.get().catch(() => null);
    return { ...EMPTY_SAVED, ...rest, token: token || rest.token || null };
  },
  async save(s) {
    let kept = false;
    try { if (s.token) await tvKey.set(s.token); else await tvKey.clear(); kept = true; } catch { kept = false; }
    await tvData.set('state', { ...s, token: kept ? null : s.token });
  },
  async clear() {
    await tvKey.clear().catch(() => {});
    await tvData.remove('state');
  },
};
/** The play log (tv-plays.ts), kept beside the rest: it is written every few minutes. */
export const tvLog = { load: () => tvData.get<unknown>('plays'), save: (v: unknown) => tvData.set('plays', v) };
/** The app's own updates (tv-update.ts): where the newest version is, and what this TV remembers about it. */
export const tvAppOffer = (token: string) => erp<TvAppOffer>('/api/tv/app', token);
export const tvAppStore = { load: () => tvData.get<TvUpdateSaved>('update'), save: (v: TvUpdateSaved) => tvData.set('update', v) };
