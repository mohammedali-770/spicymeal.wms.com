// Menu Screens, native (the website's #/menu-screens, administrator and marketing): the TV screens in each branch,
// their logins, what each plays and when, the playlists, and the pictures and videos they play. A branch account
// looks at its own screens only.
// The TVs themselves open the website's screen page. Pure functions only, so node can test them without a phone.
import type { NativeRoute } from './orders-core';

export const MSC_ROLES = ['ADMIN', 'MARKETING'];
export type MscTab = 'screens' | 'playlists' | 'files';
export const MSC_TABS: [MscTab, string][] = [['screens', 'Screens'], ['playlists', 'Playlists'], ['files', 'Pictures & videos']];
export const MS_DAYS: [string, string][] = [['0', 'Sun'], ['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat']];
export const MS_ROTATE: Record<string, string> = { 0: 'Not turned', 90: 'Turned right (portrait)', 180: 'Upside down', 270: 'Turned left (portrait)' };
export const MS_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'];

export function mscRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  if (path !== '#/menu-screens') return null;
  if (role === 'BRANCH') return { pathname: '/msc/mine' };   // its own screens, to look at only
  if (!MSC_ROLES.includes(role ?? '')) return null;
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  return { pathname: '/msc', params };
}

// ── shapes (GET /api/menu-screens*) ──
export interface MsScreen { id: number; branch_id: number; branch_name: string; slot: number; name: string | null; username: string; active: number | boolean; rotate: number;
  playlist_id: number | null; playlist_name: string | null; slots: number; now_playlist_id: number | null; now_playlist_name: string | null; now_from_slot: boolean;
  now_from?: MsNowFrom | null; now_campaign_name?: string | null; now_urgent?: MsUrgentNow | null; campaigns?: number; closed_now?: boolean; closed_from?: string | null; closed_to?: string | null;
  last_seen_at: string | null; online: boolean; state?: ScreenState; in_sync?: boolean | null; warnings?: MsWarning[]; tv?: { problem: string | null } | null }
export interface MsOverview { screens: MsScreen[]; branches: { id: number; branch_name: string }[]; totals: { screens: number; online: number; offline?: number; warning?: number; empty: number; storage_bytes: number } }
/** A branch account's own screens (GET /api/menu-screens/mine). */
export interface MsMine { id: number; branch_name: string; slot: number; name: string | null; now_playlist_name: string | null; last_seen_at: string | null;
  now_urgent?: MsUrgentNow | null; closed_now?: boolean; closed_from?: string | null; closed_to?: string | null;
  online: boolean; state: ScreenState; in_sync: boolean | null; warnings: MsWarning[]; tv: { problem: string | null } | null }
export interface MsItem { media_id: number; seconds: number; title?: string; kind?: string }
export interface MsPlaylist { id: number; name: string; active: number | boolean; items: MsItem[]; pictures: number; videos: number; picture_seconds: number; screens: number; slot_screens: number }
export interface MsMedia { id: number; title: string; kind: 'IMAGE' | 'VIDEO'; mime: string; size: number; parts: number; file_key: string; playlists: number }
export interface MsSlot { id: number; playlist_name: string; days: string; start_time: string; end_time: string; from_day: string | null; to_day: string | null }
export interface MsLogin { branch_name: string; slot: number; username: string; password: string }

// ── words and figures ──
export const msMB = (b: number | null | undefined) => `${(Number(b || 0) / 1048576).toFixed(1).replace(/\.0$/, '')} MB`;
/** The days of a time slot ('0123456' = every day); returns English day keys to translate. */
export const msDays = (d: string): string[] => (d === '0123456' ? ['Every day'] : MS_DAYS.filter(([k]) => d.includes(k)).map(([, l]) => l));
// How a screen is doing. The server says it (src/mswatch.js); an older server does not, and the state is worked out here.
export type ScreenState = 'off' | 'never' | 'waiting' | 'online' | 'warning' | 'offline' | 'closed';
export type MsWarning = 'PENDING' | 'PROBLEM' | 'STORAGE';
export const screenState = (s: { active: number | boolean; online: boolean; last_seen_at: string | null; state?: ScreenState }): ScreenState =>
  s.state ?? (!s.active ? 'off' : s.online ? 'online' : s.last_seen_at ? 'offline' : 'never');
// "Online", "Offline" and "Needs a look" mean something else on other screens: the part after ## picks the Arabic for a TV screen
export const STATE_LABEL: Record<ScreenState, [string, 'plain' | 'ok' | 'warn' | 'bad']> = { off: ['Switched off', 'plain'], never: ['Never signed in', 'plain'], waiting: ['Waiting for the TV', 'plain'],
  online: ['Online##screen', 'ok'], warning: ['Needs a look##screen', 'warn'], offline: ['Offline##screen', 'bad'], closed: ['Closed hours', 'plain'] };
export const MS_PROBLEM: Record<string, string> = { NO_ROOM: 'The TV has no room for a file', DAMAGED: 'A file arrived damaged', MISSING: 'A file could not be found',
  DOWNLOAD: 'A file could not be downloaded', CANNOT_SHOW: 'The TV cannot show one of the files' };
/** Why a screen needs a look, as sentences to translate. */
export const msWhy = (s: { warnings?: MsWarning[]; tv?: { problem: string | null } | null }): string[] => (s.warnings ?? []).map((w) =>
  (w === 'PENDING' ? 'A change has not reached the TV yet' : w === 'STORAGE' ? 'The TV is almost full' : MS_PROBLEM[s.tv?.problem ?? ''] ?? 'The TV reported a problem with a file'));
/** Why a screen plays what it plays now: a campaign, one of its time slots, its usual playlist, or the default playlist. */
export type MsNowFrom = 'urgent' | 'campaign' | 'slot' | 'usual' | 'default';
/** An urgent message a screen shows now, with its short name: the title or first words of a text, or the name of the picture or the playlist. */
export interface MsUrgentNow { id: number; kind: 'TEXT' | 'MEDIA' | 'PLAYLIST'; label: string | null; ends_at: string }
/** What a screen plays now, as words: the playlist's own name, or a sentence to translate (black in its closed hours, or
 *  nothing); and the reason to translate, with the campaign's name when a campaign plays. An urgent message goes ahead of
 *  all but the closed hours. An older server says only "from a time slot". */
export function msNow(s: { now_playlist_name: string | null; now_from_slot?: boolean; now_from?: MsNowFrom | null; now_campaign_name?: string | null; closed_now?: boolean; now_urgent?: MsUrgentNow | null }):
  { name: string | null; say: string | null; why: string | null; whyName: string | null } {
  if (s.closed_now) return { name: null, say: 'Closed hours (black screen)', why: null, whyName: null };
  if (s.now_urgent) return { name: s.now_urgent.label || null, say: s.now_urgent.label ? null : 'A picture', why: 'Urgent message', whyName: null };
  if (!s.now_playlist_name) return { name: null, say: 'Nothing', why: null, whyName: null };
  const from = s.now_from ?? (s.now_from_slot ? 'slot' : null);
  const why = from === 'campaign' ? 'Campaign' : from === 'slot' ? 'From a time slot' : from === 'default' ? 'The default playlist' : null;
  return { name: s.now_playlist_name, say: null, why, whyName: from === 'campaign' ? s.now_campaign_name || null : null };
}
/** "In sync" or "Update pending" for a linked TV that is on; nothing when it is not known. */
export const msSync = (s: { state?: ScreenState; in_sync?: boolean | null }): string | null =>
  ((s.state === 'online' || s.state === 'warning') && s.in_sync != null ? (s.in_sync ? 'In sync' : 'Update pending') : null);

/** The screens a quick button picks: all, none, or every screen with that number; others stay as they were. */
export function pickScreens(screens: { id: number; slot: number; active: number | boolean }[], chosen: number[], how: 'all' | 'none' | number): number[] {
  const on = screens.filter((s) => s.active);
  if (how === 'all') return on.map((s) => s.id);
  if (how === 'none') return [];
  return [...new Set([...chosen, ...on.filter((s) => s.slot === how).map((s) => s.id)])];
}
/** Moves one playlist item up (-1) or down (+1). */
export function moveItem<T>(items: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= items.length) return items;
  const out = items.slice();
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}
/** A file as base64 cut into the server's parts (3 MB each, a multiple of 3 bytes, so each part is whole base64). */
export function base64Parts(b64: string, partSize: number): string[] {
  const step = (partSize / 3) * 4;
  const out: string[] = [];
  for (let i = 0; i < b64.length; i += step) out.push(b64.slice(i, i + step));
  return out.length ? out : [''];
}
/** The byte size of base64 text. */
export const base64Size = (b64: string) => Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
/** Splits a data URL into its type and its base64. */
export function splitDataUrl(u: string): { mime: string; b64: string } {
  const m = /^data:([^;,]*)(;base64)?,(.*)$/s.exec(u);
  return m ? { mime: (m[1] === 'image/jpg' ? 'image/jpeg' : m[1]).toLowerCase(), b64: m[3] } : { mime: '', b64: '' };
}
export const titleOf = (name: string) => name.replace(/\.[^.]+$/, '') || 'File';
/** The screen logins as text to share or print, one line per screen. */
export const loginsText = (made: MsLogin[], words: { screen: string; user: string; pass: string }) =>
  made.map((m) => `${m.branch_name} · ${words.screen} ${m.slot}\n${words.user}: ${m.username}\n${words.pass}: ${m.password}`).join('\n\n');
