// Menu Screens, native (the website's #/menu-screens, administrator and marketing): the TV screens in each branch,
// their logins, what each plays and when, the playlists, and the pictures and videos they play. A branch account
// looks at its own screens only.
// The TVs themselves open the website's screen page. Pure functions only, so node can test them without a phone.
import type { NativeRoute } from './orders-core';

export const MSC_ROLES = ['ADMIN', 'MARKETING'];
export type MscTab = 'screens' | 'playlists' | 'campaigns' | 'groups' | 'files' | 'plays';
export const MSC_TABS: [MscTab, string][] = [['screens', 'Screens'], ['playlists', 'Playlists'], ['campaigns', 'Campaigns'], ['groups', 'Groups'], ['files', 'Pictures & videos'], ['plays', 'Play log']];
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
  last_seen_at: string | null; online: boolean; state?: ScreenState; in_sync?: boolean | null; last_playing?: string | null; warnings?: MsWarning[]; tv?: MsTv | null }
/** What a linked TV last said about itself. An older server says only the problem. */
export interface MsTv { problem: string | null; problem_at?: string | null; model?: string | null; os?: string | null; app_version?: string | null; last_seen_at?: string | null; files_ready?: number | null;
  files_total?: number | null; free_mb?: number | null; up_since?: string | null; linked_at?: string | null; linked_by_name?: string | null; app_state?: string | null }
export interface MsOverview { screens: MsScreen[]; branches: { id: number; branch_name: string }[]; totals: { screens: number; online: number; offline?: number; warning?: number; empty: number; storage_bytes: number } }
/** A branch account's own screens (GET /api/menu-screens/mine). */
export interface MsMine { id: number; branch_name: string; slot: number; name: string | null; now_playlist_name: string | null; last_seen_at: string | null;
  now_urgent?: MsUrgentNow | null; closed_now?: boolean; closed_from?: string | null; closed_to?: string | null;
  online: boolean; state: ScreenState; in_sync: boolean | null; warnings: MsWarning[]; tv: { problem: string | null } | null }
export interface MsItem { media_id: number; seconds: number; title?: string; kind?: string }
export interface MsPlaylist { id: number; name: string; active: number | boolean; items: MsItem[]; pictures: number; videos: number; picture_seconds: number; screens: number; slot_screens: number; is_default?: number | boolean }
export interface MsMedia { id: number; title: string; kind: 'IMAGE' | 'VIDEO'; mime: string; size: number; parts: number; file_key: string; playlists: number; slide?: unknown }
export interface MsSlot { id: number; playlist_name: string; days: string; start_time: string; end_time: string; from_day: string | null; to_day: string | null }
export interface MsGroup { id: number; name: string; screen_ids: number[] }
export type MsCampaignState = 'running' | 'waiting' | 'ended' | 'off';
export interface MsCampaign { id: number; name: string; playlist_id: number; playlist_name: string; priority: number; everywhere: number | boolean; group_ids: number[]; screen_ids: number[]; screens: number;
  days: string; start_time: string | null; end_time: string | null; from_day: string | null; to_day: string | null; active: number | boolean; state: MsCampaignState }
/** GET /api/menu-screens/plan */
export interface MsPlan { groups: MsGroup[]; campaigns: MsCampaign[] }
export type MsUrgentKind = 'TEXT' | 'MEDIA' | 'PLAYLIST';
export interface MsUrgentRow { id: number; kind: MsUrgentKind; title: string | null; body: string | null; media_title: string | null; playlist_name: string | null; everywhere: number | boolean; screen_ids: number[]; screens: number;
  ends_at: string; by_name: string | null }
/** GET /api/menu-screens/urgent */
export interface MsUrgentList { showing: MsUrgentRow[]; minutes: number[] }
export type MsCommandKind = 'SYNC' | 'SHOT' | 'RESTART' | 'CLEAR';
export interface MsCommand { id: number; kind: MsCommandKind; status: 'WAITING' | 'SENT' | 'DONE' | 'FAILED'; note: string | null; created_at: string; by_name: string | null }
/** GET /api/menu-screens/screens/:id/remote */
export interface MsRemote { linked: boolean; active: boolean; commands: MsCommand[]; shot_at: string | null }
export type MsPlayBy = 'file' | 'why' | 'screen' | 'day';
export interface MsPlayed { plays: number; seconds: number; screens: number; first_at: string | null; last_at: string | null; kind?: string; name?: string; media_id?: number | null; urgent_id?: number | null; campaign_id?: number | null;
  screen_id?: number; branch_name?: string; slot?: number; day?: string }
/** GET /api/menu-screens/plays */
export interface MsPlays { from: string; to: string; total: { plays: number; seconds: number; screens: number }; rows: MsPlayed[] }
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
/** Whether a TV has the newest app, and how it will get it (the website's MS_APP_STATE). */
export const MS_APP_STATE: Record<string, string> = { NEWEST: 'Has the newest version', AUTO: 'Updates by itself at night', HAND: 'Needs one OK on the TV',
  FAILED: 'The update did not work', PLAY: 'Updated by Google Play', OLD: 'Install the new file by hand once' };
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

/** The screens a quick button picks: all, none, every screen with that number, or a group's screens; others stay as they were. */
export function pickScreens(screens: { id: number; slot: number; active: number | boolean }[], chosen: number[], how: 'all' | 'none' | number | number[]): number[] {
  const on = screens.filter((s) => s.active);
  if (how === 'all') return on.map((s) => s.id);
  if (how === 'none') return [];
  return [...new Set([...chosen, ...on.filter((s) => (Array.isArray(how) ? how.includes(s.id) : s.slot === how)).map((s) => s.id)])];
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

// ── a linked TV and its remote control ──
export const msRoom = (mb: number | null | undefined) => (mb == null ? '—' : mb >= 1024 ? `${(mb / 1024).toFixed(1).replace(/\.0$/, '')} GB` : `${mb} MB`);
export const MS_CMD: [MsCommandKind, string][] = [['SYNC', 'Read the content again'], ['SHOT', 'Take a picture of the screen'], ['RESTART', 'Start the player again'], ['CLEAR', 'Clear the files on the TV']];
/** What is said before a request that interrupts the screen. */
export const MS_CMD_SURE: Partial<Record<MsCommandKind, string>> = {
  RESTART: 'The TV stops playing for a moment and starts again, as if the app had just been opened. Use it when a screen is stuck.',
  CLEAR: 'The TV deletes its pictures and videos and downloads all of them again. The screen is empty until they have arrived, which can take several minutes on a slow line.' };
const MS_CMD_WHY: Record<string, string> = { NOT_PICKED_UP: 'The TV did not pick it up in half an hour', NO_ANSWER: 'The TV did not answer', UNLINKED: 'The TV was unlinked',
  NOT_SUPPORTED: 'This TV cannot do it', BAD_PICTURE: 'The picture did not arrive whole', ERROR: 'It failed on the TV' };
/** How a request went: the badge, and why it failed. */
export function msCommandSays(c: { status: MsCommand['status']; note: string | null }): { label: string; tone: 'ok' | 'bad' | 'info' | 'plain'; why: string | null } {
  if (c.status === 'DONE') return { label: 'Done', tone: 'ok', why: null };
  if (c.status === 'FAILED') return { label: 'Failed', tone: 'bad', why: MS_CMD_WHY[c.note ?? ''] ?? MS_CMD_WHY.ERROR };
  return c.status === 'SENT' ? { label: 'The TV is doing it', tone: 'info', why: null } : { label: 'Waiting for the TV', tone: 'plain', why: null };
}
export const msOpenCommands = (r: { commands: { status: string }[] } | undefined) => !!r?.commands.some((c) => c.status === 'WAITING' || c.status === 'SENT');
/** The 8 digits of a TV's code, however they were typed (spaces, Arabic digits); null when it is not a code. */
export function msCode(v: string): string | null {
  const d = v.replace(/[٠-٩]/g, (x) => String(x.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 0x6f0)).replace(/[\s-]/g, '');
  return /^\d{8}$/.test(d) ? d : null;
}

// ── campaigns, groups and urgent messages ──
export const MS_PRIORITY: Record<number, string> = { 1: 'Low', 2: 'Normal', 3: 'High' };
export const MS_CAMPAIGN_STATE: Record<MsCampaignState, [string, 'ok' | 'info' | 'plain']> = { running: ['Playing now', 'ok'], waiting: ['Waiting for its time', 'info'], ended: ['Ended##campaign', 'plain'], off: ['Switched off', 'plain'] };
export const MS_URGENT_KIND: [MsUrgentKind, string][] = [['TEXT', 'A text'], ['MEDIA', 'A picture'], ['PLAYLIST', 'A playlist']];
export const MS_URGENT_TIME: Record<number, string> = { 15: '15 minutes', 30: '30 minutes', 60: '1 hour', 120: '2 hours', 240: '4 hours', 480: '8 hours', 1440: '24 hours' };
const cut = (x: string) => (x.length > 140 ? `${x.slice(0, 140)}…` : x);
/** What an urgent message shows: its name, and under a title the text. */
export const msUrgentWords = (u: { kind: MsUrgentKind; title: string | null; body: string | null; media_title: string | null; playlist_name: string | null }): { name: string; more: string | null } =>
  (u.kind === 'TEXT' ? { name: u.title || cut(u.body ?? ''), more: u.title && u.body ? cut(u.body) : null } : { name: (u.kind === 'MEDIA' ? u.media_title : u.playlist_name) ?? '', more: null });
/** What a campaign needs before it can be saved, as a sentence to translate; null when it is ready. */
export function msCampaignMissing(c: { name: string; playlist_id: string; days: string; everywhere: boolean; group_ids: number[]; screen_ids: number[]; start_time: string; end_time: string }): string | null {
  if (!c.name.trim()) return 'Name is required';
  if (!c.playlist_id) return 'Choose a playlist';
  if (!c.days) return 'Choose at least one day';
  if (!c.start_time !== !c.end_time) return 'Give both times, or leave both empty to play all day';
  if (!c.everywhere && !c.group_ids.length && !c.screen_ids.length) return 'Choose where the campaign plays: every screen, a group, or single screens';
  return null;
}
/** What an urgent message needs before it can be sent. */
export const msClosedMissing = (from: string, to: string): string | null => (!from !== !to ? 'Give both times, or leave both empty to take the closed hours away' : null);
/** The one refusal with a name in it (a group that a campaign needs), as a phrase with its value. */
export function msRefusal(msg: string): { phrase: string; vars: Record<string, string> } {
  const m = /^The campaign "(.+)" plays only on this group\. Change or delete the campaign first\.$/s.exec(msg);
  return m ? { phrase: 'The campaign "{name}" plays only on this group. Change or delete the campaign first.', vars: { name: m[1] } } : { phrase: msg, vars: {} };
}
export function msUrgentMissing(u: { kind: MsUrgentKind; title: string; body: string; media_id: string; playlist_id: string; everywhere: boolean; screen_ids: number[] }): string | null {
  if (u.kind === 'TEXT' && !u.title.trim() && !u.body.trim()) return 'Write the message';
  if (u.kind === 'MEDIA' && !u.media_id) return 'Choose a picture';
  if (u.kind === 'PLAYLIST' && !u.playlist_id) return 'Choose a playlist';
  return !u.everywhere && !u.screen_ids.length ? 'Choose at least one screen' : null;
}

// ── play log ──
export const MS_BY: [MsPlayBy, string][] = [['file', 'Picture or video'], ['why', 'Campaign or message'], ['screen', 'Screen'], ['day', 'Day']];
/** Seconds as hours:minutes; anything shown at all is at least a minute. */
export const msHours = (sec: number) => { const m = sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
const MS_KIND: Record<string, string> = { IMAGE: 'Picture##screen', VIDEO: 'Video', SLIDE: 'Text slide', TEXT: 'Urgent message' };
/** What a line of the log stands for: a name as it is, or words to translate; and a small line under it to translate. */
export function msPlayedWhat(r: MsPlayed, by: MsPlayBy): { name: string | null; say: string | null; sub: string | null } {
  if (by === 'screen') return { name: r.branch_name ?? '', say: null, sub: null };
  if (by === 'day') return { name: null, say: null, sub: null };
  if (by === 'file') return { name: r.name || '—', say: null, sub: MS_KIND[r.kind ?? ''] ?? null };
  if (r.kind === 'USUAL') return { name: null, say: 'The usual playlists and time slots', sub: null };
  return { name: r.name || null, say: r.name ? null : r.kind === 'CAMPAIGN' ? 'A deleted campaign' : 'A message', sub: r.kind === 'CAMPAIGN' ? 'Campaign##screen' : 'Urgent message' };
}
/** The filter that opens one line of the log, and by what its details are listed: a file, a campaign or a message by
 *  screen; a screen or a day by file. */
export function msPlayedOpen(r: MsPlayed, by: MsPlayBy): { by: MsPlayBy; q: Record<string, string> } {
  const one = by === 'file' ? (r.media_id ? { media_id: r.media_id } : { urgent_id: r.urgent_id }) : by === 'screen' ? { screen_id: r.screen_id } : by === 'day' ? { from: r.day, to: r.day }
    : r.kind === 'USUAL' ? { usual: 1 } : r.kind === 'CAMPAIGN' ? { campaign_id: r.campaign_id } : { urgent_id: r.urgent_id };
  return { by: by === 'file' || by === 'why' ? 'screen' : 'file', q: Object.fromEntries(Object.entries(one).map(([k, v]) => [k, String(v ?? '')])) };
}
