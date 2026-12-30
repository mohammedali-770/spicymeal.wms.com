// TV mode: this app on a branch TV plays a menu screen (the website's Menu Screens, spicymeal-wms/src/mstv.js).
// The TV is not signed in as a person. It shows a code; marketing types it in Menu Screens; the TV then gets a key
// of its own. From then on it plays the screen's feed by itself: it keeps every picture and video on the TV, decides
// which playlist is due from its own clock, and goes on playing, and switching on time, when the internet is down.
// Everything here is plain TypeScript with the network, the files and the clock handed in, so node can test it.

import { MAX_SENT, PlayLog, type PlayLine, type PlayWhat } from './tv-plays.ts';

// ── shapes (spicymeal-wms/src/menuscreens.js feedBody, src/mstv.js) ──
export interface TvMedia { kind: 'IMAGE' | 'VIDEO'; mime: string; size: number; parts: number; key: string; sums?: string[] }
/** Something that plays instead of the usual playlist while it matches: one of the screen's own time slots (rank 0, or none)
 *  or a campaign (rank 1 to 3, with its name). */
export interface TvSlot { id: number; rank?: number; name?: string; playlist_id: number; days: string; start_time: string; end_time: string; from_day: string | null; to_day: string | null }
export interface TvScreen { id: number; slot: number; name: string | null; branch_name?: string; rotate: number }
export interface TvFeed {
  screen: TvScreen; playlist_id: number | null; slots: TvSlot[];
  /** Closed hours: between these two times, every day, the screen is black. */
  closed?: { start_time: string; end_time: string } | null;
  /** An urgent message: until its end time it shows instead of everything else (the closed hours stay black). Either a
   *  text to draw, or the key of a playlist in this feed (a picture is a playlist of one). */
  urgent?: TvUrgent | null;
  playlists: Record<string, { name: string; items: { media_id: number; seconds: number }[] }>;
  media: Record<string, TvMedia>; version: string;
}
export interface TvUrgent { id: number; until: string; playlist?: string; title?: string; body?: string }
/** What marketing asked this TV to do (spicymeal-wms/src/msremote.js): read its content again, start the player again,
 *  clear the kept files, or send a picture of the screen. */
export type TvCommandKind = 'SYNC' | 'RESTART' | 'CLEAR' | 'SHOT';
export interface TvCommand { id: number; kind: TvCommandKind }
export interface TvAsked { commands?: TvCommand[]; cmd_seq?: number }
export interface TvBeat extends TvAsked { screen: TvScreen; version: string; poll_seconds: number; beat_seconds: number; feed_url: string | null; version_url: string | null; server_time: string;
  /** The ERP kept the play log that came with the report. */
  plays_ok?: boolean;
  /** The newest version of this app, for a TV that updates itself (tv-update.ts). */
  app?: { code: number; version: string } | null }
export interface TvPairStart { code: string; key: string; expires_in: number; check_seconds: number }
export type TvPairCheck = { waiting: true; expires_in: number; check_seconds: number } | { linked: true; token: string; screen: TvScreen };
export interface TvLinks { links: Record<string, string[]>; expires_in: number }

// A refusal from the ERP or the file storage. status 0 = could not be reached.
export class TvError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, message: string, code: string | null = null) { super(message); this.status = status; this.code = code; }
  get offline() { return this.status === 0; }
}

// ───────────────────────── what plays when ─────────────────────────
// The same rule as the server (slotMatches in src/menuscreens.js): Riyadh time (UTC+3), days 0 = Sunday … 6 = Saturday.
export function riyadhNow(t: number) {
  const d = new Date(t + 3 * 3600e3);
  return { day: d.toISOString().slice(0, 10), dow: d.getUTCDay(), time: d.toISOString().slice(11, 16) };
}
export function slotMatches(s: TvSlot, at: { day: string; dow: number; time: string }): boolean {
  const inDates = (d: string) => !(s.from_day && d < s.from_day) && !(s.to_day && d > s.to_day);
  const days = String(s.days || '');
  if (s.start_time < s.end_time) return inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time && at.time < s.end_time;
  // past midnight: the evening of a chosen day, and the early hours of the day after it
  const before = new Date(Date.parse(`${at.day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
  return (inDates(at.day) && days.includes(String(at.dow)) && at.time >= s.start_time) || (inDates(before) && days.includes(String((at.dow + 6) % 7)) && at.time < s.end_time);
}
/** Is the screen in its closed hours at time t? */
export function closedNow(f: TvFeed | null, t: number): boolean {
  const c = f?.closed;
  if (!c || typeof c.start_time !== 'string' || typeof c.end_time !== 'string' || c.start_time === c.end_time) return false;
  return slotMatches({ id: 0, playlist_id: 0, days: '0123456', start_time: c.start_time, end_time: c.end_time, from_day: null, to_day: null }, riyadhNow(t));
}
/** The urgent message that shows at time t, or null: its end time has not come (by this TV's own clock), the screen is
 *  not in its closed hours, and it has something to show (a text, or a playlist that is in the feed). */
export function urgentNow(f: TvFeed | null, t: number): TvUrgent | null {
  const u = f?.urgent;
  if (!f || !u || typeof u !== 'object' || typeof u.id !== 'number' || typeof u.until !== 'string') return null;
  const until = Date.parse(u.until);
  if (!(t < until) || closedNow(f, t)) return null;
  if (typeof u.playlist === 'string') return f.playlists[u.playlist] ? u : null;
  return (typeof u.title === 'string' && u.title) || (typeof u.body === 'string' && u.body) ? u : null;
}
/** The key the player follows for an urgent message: its playlist, or a key of its own for a text. */
const urgentKey = (u: TvUrgent) => u.playlist ?? `u${u.id}`;
/** The playlist that is due at time t. An urgent message goes first. Then, of the entries that match, the highest rank
 *  plays (a campaign before a time slot, a higher priority before a lower one) and of two alike the one added last; with
 *  none, the usual playlist. Nothing is due in the closed hours. */
export const duePlaylist = (f: TvFeed | null, t: number): string | null => due(f, t).pid;
/** The same with the reason: the campaign or the urgent message it plays for (0 = neither), for the play log. */
export function due(f: TvFeed | null, t: number): { pid: string | null; c: number; u: number } {
  if (!f || closedNow(f, t)) return { pid: null, c: 0, u: 0 };
  const u = urgentNow(f, t);
  if (u) return { pid: urgentKey(u), c: 0, u: u.id };
  const at = riyadhNow(t);
  const hit = [...f.slots].sort((a, b) => (b.rank || 0) - (a.rank || 0) || b.id - a.id).find((s) => slotMatches(s, at) && f.playlists[s.playlist_id]);
  const pid = hit ? hit.playlist_id : f.playlist_id;
  return { pid: pid && f.playlists[pid] ? String(pid) : null, c: hit?.rank ? hit.id : 0, u: 0 };
}

// ───────────────────────── small helpers ─────────────────────────
/** How large an urgent message in words is drawn on a screen of this size (after turning). It is read from across the
 *  room, so the sizes follow the shorter side; a long text is drawn smaller until its estimated lines fit. */
export function noticeSize(width: number, height: number, title = '', body = '') {
  const side = Math.max(240, Math.min(width, height));
  const pad = Math.round(side * 0.08); const gap = Math.round(side * 0.05);
  const lines = (words: string, size: number) => (words ? words.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil((l.length * size * 0.6) / (width - 2 * pad))), 0) : 0);
  let k = 1;
  const tall = () => lines(title, side * 0.1 * k) * side * 0.1 * k * 1.3 + lines(body, side * 0.058 * k) * side * 0.058 * k * 1.5 + 2 * gap;
  while (k > 0.3 && tall() > height - 2 * pad) k -= 0.05;
  return { title: Math.round(side * 0.1 * k), body: Math.round(side * 0.058 * k), pad, gap };
}
/** Arabic letters in a text: it is then drawn in the Arabic typeface. */
export const wordsLang = (s: string): 'ar' | 'en' => (/[\u0600-\u06FF]/.test(s) ? 'ar' : 'en');
/** A feed as it arrived (from the ERP, the file storage, or the TV's own memory) is only played when it has the right shape. */
export function checkFeed(raw: unknown): TvFeed | null {
  const f = raw as TvFeed | null;
  if (!f || typeof f !== 'object' || typeof f.version !== 'string' || !f.version || !f.screen || typeof f.screen.id !== 'number') return null;
  if (!Array.isArray(f.slots) || !f.playlists || typeof f.playlists !== 'object' || !f.media || typeof f.media !== 'object') return null;
  for (const m of Object.values(f.media)) {
    if (!m || typeof m.key !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(m.key) || !(m.parts > 0) || !(m.size > 0) || (m.kind !== 'IMAGE' && m.kind !== 'VIDEO')) return null;
  }
  for (const p of Object.values(f.playlists)) if (!p || !Array.isArray(p.items)) return null;
  return f;
}
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' };
/** The file name a picture or video is kept under on the TV (the player needs the right ending). */
export const fileName = (m: TvMedia) => `${m.key}.${EXT[m.mime] ?? 'bin'}`;
/** 12345678 → "1234 5678", as the TV shows its code. */
export const showCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code);
export const screenLabel = (s: TvScreen | null | undefined) => (s ? `${s.branch_name || ''} · ${s.slot}${s.name ? ` · ${s.name}` : ''}` : '');
// A link read again and again must not be answered from an old copy on the way.
/** Whether the app opens as a menu screen: a TV does unless somebody chose to sign in on it; any other device only when asked to. */
export const tvModeOn = (saved: string | null, isTv: boolean) => saved === '1' || (saved !== '0' && isTv);
export const fresh = (url: string, t: number) => `${url}${url.includes('?') ? '&' : '?'}t=${Math.floor(t / 1000)}`;

// ───────────────────────── the engine ─────────────────────────
export interface TvSaved {
  token: string | null;      // the TV's own key, once linked
  pairKey: string | null;    // while a code is on the screen: the key the TV asks with
  code: string | null; codeUntil: number;
  feed: TvFeed | null; feedUrl: string | null; versionUrl: string | null;
  clockOffset: number;       // server time minus the TV's clock (a TV's clock is often wrong)
}
export const EMPTY_SAVED: TvSaved = { token: null, pairKey: null, code: null, codeUntil: 0, feed: null, feedUrl: null, versionUrl: null, clockOffset: 0 };

/** How the TV is doing, said with each report: seconds the app has been running, free room in MB ('' = not known), how many
 *  files of its newest content are on the TV, and what last went wrong with a file ('' = nothing). All as text: it travels in the address. */
export type TvHealth = { up: string; free: string; ready: string; total: string; problem: TvProblem | '' };
export type TvProblem = 'NO_ROOM' | 'DAMAGED' | 'MISSING' | 'DOWNLOAD' | 'CANNOT_SHOW';
/** What a failed download means for the ERP's list. No internet, and a refusal of this TV itself, are not file problems. */
export function problemOf(e: unknown): TvProblem | '' {
  if (!(e instanceof TvError) || e.offline || e.status === 401 || e.status === 403) return '';
  return e.status === 507 ? 'NO_ROOM' : e.status === 422 ? 'DAMAGED' : e.status === 404 ? 'MISSING' : 'DOWNLOAD';
}

/** A download that failed, from what the file system said about it. A server that answered with a refusal keeps its number
 *  ("HTTP 404" on Android, "status 404" on an iPhone), so the ERP hears of a missing or refused file; anything else (no
 *  connection, a time-out, a connection that broke) counts as no internet, and is tried again without a word. */
export function downloadError(e: unknown): TvError {
  const said = e instanceof Error ? e.message : String(e ?? '');
  const m = /\b(?:HTTP|status)\s+([45]\d\d)\b/i.exec(said);
  return new TvError(m ? Number(m[1]) : 0, 'The file could not be downloaded');
}

export interface TvNet {
  pairStart(info: { model: string | null; os: string | null; app_version: string | null }): Promise<TvPairStart>;
  pairCheck(key: string): Promise<TvPairCheck>;
  beat(token: string, q: { playing: string; version: string; app_version: string; app?: string } & TvHealth, plays?: PlayLine[]): Promise<TvBeat>;
  feed(token: string, q: { playing: string; version: string }): Promise<TvFeed & TvAsked & { poll_seconds?: number; beat_seconds?: number; server_time?: string }>;
  /** How a request went. A picture of the screen (a JPEG, as base64) goes with it. */
  done(token: string, id: number, r: { ok: boolean; note?: string; shot?: string }): Promise<unknown>;
  links(token: string, keys: string[]): Promise<TvLinks>;
  text(url: string): Promise<string>;   // a file in the file storage
  json(url: string): Promise<unknown>;
}
export interface TvFiles {
  /** Where the file is on the TV, or null when it is not there (or not whole). */
  have(m: TvMedia): Promise<string | null>;
  /** Downloads the file's parts from these addresses and keeps it; answers where it is. */
  fetch(m: TvMedia, urls: string[], token: string): Promise<string>;
  /** Deletes one kept file (it could not be shown). */
  drop(m: TvMedia): Promise<void>;
  /** Deletes every kept file that is not in the list. */
  tidy(keep: TvMedia[]): Promise<void>;
  /** Free room on the TV in MB, when the TV tells. */
  freeMb?(): number | null;
}
export interface TvStore { load(): Promise<TvSaved | null>; save(s: TvSaved): Promise<void>; clear(): Promise<void> }
export interface TvDeps {
  net: TvNet; files: TvFiles; store: TvStore;
  now(): number;
  later(fn: () => void, ms: number): unknown;
  cancel(handle: unknown): void;
  info: { model: string | null; os: string | null; app_version: string | null };
  /** A picture of what the screen shows now: a JPEG as base64. Missing where the device cannot take one. */
  shot?(): Promise<string>;
  /** Where the play log is kept on the TV. */
  log?: { load(): Promise<unknown>; save(v: unknown): Promise<void> };
  /** Starts the player again, as if the app had just been opened. */
  restart?(): void;
  /** Keeps the app itself up to date (tv-update.ts): it hears of the newest version with each report. */
  updater?: { says: string | null; heard(app: { code: number; version: string } | null | undefined, token: string, t: number, closed: boolean): Promise<void>; clear(): Promise<void> };
}

export type TvIdle = 'starting' | 'loading' | 'empty' | 'off' | 'closed';   // closed: its closed hours, a black screen
export type TvView =
  | { kind: 'pairing'; code: string | null; problem: 'offline' | 'busy' | null }
  | { kind: 'idle'; why: TvIdle; screen: TvScreen | null; done: number; total: number }
  | { kind: 'playing'; turn: number; media: TvMedia; uri: string; seconds: number; rotate: number; screen: TvScreen }
  | { kind: 'text'; id: number; title: string; body: string; rotate: number; screen: TvScreen };   // an urgent message in words

const SLOT_CHECK_MS = 20e3;
const VIDEO_GUARD_MS = 30 * 60e3; // a video that never starts or never ends does not stop the screen
const RETRY_MS = 10e3;
const LOG_MS = 15 * 60e3;         // the play log goes with a report this often, not with every one

export class TvEngine {
  view: TvView = { kind: 'idle', why: 'starting', screen: null, done: 0, total: 0 };
  private s: TvSaved = { ...EMPTY_SAVED };
  private listeners = new Set<(v: TvView) => void>();
  private uris = new Map<string, string>();
  private ready: string | null = null;      // the version whose files are all on the TV: what is playing
  private bad = new Map<string, number>();  // files the screen could not show, and how often
  private pid: string | null | undefined = undefined;
  private idx = 0;
  private turn = 0;
  private showing: string | null = null;
  private off = false;
  private preparing = false;
  private waiting: TvFeed | null = null;   // a newer feed that arrived while files were still coming
  private getting: Promise<boolean> | null = null; // the set of files being fetched now
  private pollS = 60; private beatS = 300;
  private lastBeat = 0;
  private since: number | null = null;      // when the app started
  private problem: TvProblem | '' = '';     // what last went wrong with a file
  private want = { ready: 0, total: 0 };    // the files of the newest content, and how many of them are on the TV
  private cmdSeq: string | null = null;     // the number of the last request the ERP knows this TV has asked about
  private doing = false;                    // requests are done one after the other
  private todo: TvCommand[] = [];           // the ones handed over and not done yet: the ERP hands each over only once
  private log = new PlayLog(() => this.clock());
  private saving: Promise<void> = Promise.resolve();
  private lastLog: number | null = null;    // when the ERP last took the play log
  private what: PlayWhat = { p: 0, m: 0, c: 0, u: 0 }; // what the view that is shown next stands for in the play log
  private stopped = true;
  private timers: Record<string, unknown> = {};

  private d: TvDeps;
  constructor(d: TvDeps) { this.d = d; }

  subscribe = (fn: (v: TvView) => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  current = () => this.view;
  private show(v: TvView) {
    if (v.kind === 'playing' || v.kind === 'text') this.log.start(this.what); else this.log.end();
    this.view = v; for (const fn of this.listeners) fn(v);
  }
  /** The version this TV plays (its files are all here). */
  get version() { return this.ready ?? ''; }
  private at(name: string, ms: number, fn: () => void) {
    if (this.timers[name] !== undefined) this.d.cancel(this.timers[name]);
    this.timers[name] = this.d.later(() => { this.timers[name] = undefined; if (!this.stopped) fn(); }, ms);
  }
  private drop(name: string) { if (this.timers[name] !== undefined) { this.d.cancel(this.timers[name]); this.timers[name] = undefined; } }
  private clock() { return this.d.now() + this.s.clockOffset; }
  private save() { return this.d.store.save(this.s).catch(() => {}); }
  private keepLog() { this.log.tick(); return this.writeLog(this.log.save()); }
  private writeLog(v: unknown) { return (this.saving = this.saving.then(() => this.d.log?.save(v)).catch(() => {})); } // one after the other
  // this TV is another player from now on, or none: what it counted belonged to the link that ended
  private async dropLog() { this.log.clear(); this.lastLog = null; await this.writeLog([]); }
  get linked() { return !!this.s.token; }
  /** The TV's own key, for the search for updates. */
  get token() { return this.s.token; }
  playingLabel() {
    if (this.view.kind === 'text') return (this.view.title || this.view.body).slice(0, 80);
    return this.pid && this.s.feed?.playlists[this.pid] ? this.s.feed.playlists[this.pid].name : '';
  }

  /** How the TV is doing, for its report. */
  health(): TvHealth {
    const free = this.d.files.freeMb?.() ?? null;
    return { up: String(Math.max(0, Math.round((this.d.now() - (this.since ?? this.d.now())) / 1e3))), free: free == null ? '' : String(free),
      ready: String(this.want.ready), total: String(this.want.total), problem: this.problem };
  }

  async start() {
    this.since ??= this.d.now();
    this.stopped = false;
    const saved = await this.d.store.load().catch(() => null);
    this.s = { ...EMPTY_SAVED, ...(saved ?? {}) };
    this.s.feed = checkFeed(this.s.feed);
    if (this.s.token) { this.log.load(await this.d.log?.load().catch(() => null)); return this.startLinked(); }
    return this.startPairing();
  }
  stop() {
    if (!this.stopped && this.s.token) void this.keepLog();
    this.stopped = true;
    for (const k of Object.keys(this.timers)) this.drop(k);
  }

  // ── a code on the screen ──
  private async startPairing() {
    this.pid = undefined; this.showing = null; this.off = false; this.ready = null;
    if (this.s.pairKey && this.s.code && this.s.codeUntil > this.d.now() + 30e3) {
      this.show({ kind: 'pairing', code: this.s.code, problem: null });
      return this.at('pair', 1e3, () => { void this.checkPair(); });
    }
    return this.newCode();
  }
  private async newCode() {
    try {
      const r = await this.d.net.pairStart(this.d.info);
      if (this.stopped) return;
      this.s = { ...EMPTY_SAVED, clockOffset: this.s.clockOffset, pairKey: r.key, code: r.code, codeUntil: this.d.now() + r.expires_in * 1e3 };
      await this.save();
      this.show({ kind: 'pairing', code: r.code, problem: null });
      this.at('pair', Math.max(2, r.check_seconds) * 1e3, () => { void this.checkPair(); });
    } catch (e) {
      const busy = e instanceof TvError && e.status === 429;
      this.show({ kind: 'pairing', code: null, problem: busy ? 'busy' : 'offline' });
      this.at('pair', busy ? 5 * 60e3 : RETRY_MS, () => { void this.newCode(); });
    }
  }
  private async checkPair() {
    const key = this.s.pairKey;
    if (!key) return this.newCode();
    try {
      const r = await this.d.net.pairCheck(key);
      if (this.stopped) return;
      if ('linked' in r) {
        this.s = { ...EMPTY_SAVED, clockOffset: this.s.clockOffset, token: r.token };
        await this.save();
        await this.dropLog();
        this.show({ kind: 'idle', why: 'loading', screen: r.screen, done: 0, total: 0 });
        return this.startLinked();
      }
      if (this.view.kind === 'pairing' && this.view.problem) this.show({ kind: 'pairing', code: this.s.code, problem: null });
      // a code about to run out is replaced a little early, so nobody types a code that stops working under their hands
      if (r.expires_in < 20) return this.newCode();
      this.at('pair', Math.max(2, r.check_seconds) * 1e3, () => { void this.checkPair(); });
    } catch (e) {
      if (e instanceof TvError && !e.offline && e.status < 500) return this.newCode(); // expired, or no longer known
      if (this.view.kind === 'pairing') this.show({ kind: 'pairing', code: this.s.code, problem: 'offline' });
      this.at('pair', RETRY_MS, () => { void this.checkPair(); });
    }
  }

  // ── linked: play, report, look for changes ──
  private async startLinked() {
    this.drop('pair');
    // what this TV played last plays at once, even before the internet answers
    if (this.s.feed) await this.adopt(this.s.feed, true);
    else this.show({ kind: 'idle', why: 'loading', screen: null, done: 0, total: 0 });
    await this.beat();
    if (this.stopped || !this.s.token) return;
    this.at('poll', this.pollS * 1e3, () => { void this.poll(); });
    this.at('slot', SLOT_CHECK_MS, () => this.slotCheck());
  }
  private slotCheck() {
    this.log.tick();
    // a time slot starts or ends: switch without waiting for the picture or video to finish
    if (this.ready && this.s.feed && !this.off && duePlaylist(this.s.feed, this.clock()) !== this.pid) this.next();
    this.at('slot', SLOT_CHECK_MS, () => this.slotCheck());
  }

  /** The report to the ERP. It answers with the version the TV should have and where its feed files are. */
  async beat(): Promise<void> {
    const token = this.s.token;
    if (!token) return;
    this.lastBeat = this.d.now();
    this.at('beat', this.beatS * 1e3, () => { void this.beat(); });
    try {
      const sent = this.d.now();
      // kept on the TV before it is sent, so that after a power cut the TV never counts on from less than the ERP has
      await this.keepLog();
      const lines = this.lastLog === null || sent - this.lastLog >= LOG_MS - 5e3 ? this.log.unsent() : [];
      const b = await this.d.net.beat(token, { playing: this.playingLabel(), version: this.version, app_version: this.d.info.app_version ?? '', ...(this.d.updater?.says ? { app: this.d.updater.says } : {}), ...this.health() }, lines.length ? lines : undefined);
      if (this.stopped || this.s.token !== token) return;
      if (lines.length && b.plays_ok) { this.log.sent(lines); if (lines.length < MAX_SENT) this.lastLog = sent; }
      const server = Date.parse(b.server_time);
      if (Number.isFinite(server)) this.s.clockOffset = Math.round(server - (sent + this.d.now()) / 2);
      this.s.feedUrl = b.feed_url; this.s.versionUrl = b.version_url;
      if (b.poll_seconds >= 15) this.pollS = b.poll_seconds;
      if (b.beat_seconds >= 60) this.beatS = b.beat_seconds;
      await this.save();
      if (this.off) { this.off = false; this.pid = undefined; this.next(); }
      void this.d.updater?.heard(b.app, token, this.clock(), closedNow(this.s.feed, this.clock())).catch(() => {});
      if (b.version !== this.ready) await this.loadFeed();
      if (b.cmd_seq !== undefined) this.cmdSeq = String(b.cmd_seq);
      await this.run(b.commands, token);
    } catch (e) { await this.refused(e, token); }
  }
  // what the ERP's refusal means for the TV. Anything else (no internet, the server busy) changes nothing: it goes on playing.
  private async refused(e: unknown, token: string) {
    if (!(e instanceof TvError) || this.s.token !== token) return;
    if (e.status === 401 && e.code === 'UNLINKED') return this.unlinked();
    if (e.status === 403 && e.code === 'OFF') {
      this.off = true; this.showing = null; this.drop('item');
      this.show({ kind: 'idle', why: 'off', screen: this.s.feed?.screen ?? null, done: 0, total: 0 });
    }
  }
  private async unlinked() {
    for (const k of ['beat', 'poll', 'slot', 'item']) this.drop(k);
    this.uris.clear(); this.bad.clear(); this.ready = null; this.waiting = null;
    this.problem = ''; this.want = { ready: 0, total: 0 }; this.cmdSeq = null; this.todo = [];
    this.s = { ...EMPTY_SAVED, clockOffset: this.s.clockOffset };
    await this.dropLog();
    await this.d.store.clear().catch(() => {});
    await this.d.files.tidy([]).catch(() => {});
    void this.d.updater?.clear();
    if (!this.stopped) await this.startPairing();
  }

  /** Every minute: has what this screen plays changed? Read from the file storage when the server has one. */
  async poll(): Promise<void> {
    const token = this.s.token;
    if (!token) return;
    this.at('poll', this.pollS * 1e3, () => { void this.poll(); });
    if (this.off) return;
    if (!this.s.versionUrl || !this.s.feedUrl) {
      // no file storage: the whole feed comes from the ERP, which also counts as a sign of life
      try {
        const f = await this.d.net.feed(token, { playing: this.playingLabel(), version: this.version });
        if (this.stopped || this.s.token !== token) return;
        const feed = checkFeed(f);
        if (feed && feed.version !== this.ready) await this.adopt(feed, false);
        if (f.cmd_seq !== undefined) this.cmdSeq = String(f.cmd_seq);
        await this.run(f.commands, token);
      } catch (e) { await this.refused(e, token); }
      return;
    }
    try {
      // the file holds the content's version and, after it, a number that moves when marketing asks this TV to do something
      const [v, seq] = (await this.d.net.text(fresh(this.s.versionUrl, this.d.now()))).trim().split(/\s+/);
      if (this.stopped || this.s.token !== token) return;
      if (v && v !== this.ready) await this.loadFeed();
      // asked to do something: report now (the answer holds the request), but not more than once in ten seconds
      if (seq && this.cmdSeq !== null && seq !== this.cmdSeq && this.d.now() - this.lastBeat > 10e3 && !this.stopped && this.s.token === token) await this.beat();
    } catch (e) {
      // the address stopped working (the TV was unlinked, or the link ran out): ask the ERP, but not more than once a minute
      if (e instanceof TvError && !e.offline && this.d.now() - this.lastBeat > 55e3) await this.beat();
    }
  }
  // Says whether the content, with all its files, is on the TV afterwards.
  private async loadFeed(again = false): Promise<boolean> {
    const token = this.s.token;
    if (!token) return false;
    let raw: unknown = null;
    let asked: TvCommand[] | undefined;
    try {
      if (this.s.feedUrl) raw = await this.d.net.json(fresh(this.s.feedUrl, this.d.now()));
    } catch { raw = null; }
    try {
      if (!checkFeed(raw)) {
        const f = await this.d.net.feed(token, { playing: this.playingLabel(), version: this.version });
        raw = f; asked = f.commands;   // the ERP's own answer hands requests over too
      }
    } catch (e) { await this.refused(e, token); return false; }
    if (this.stopped || this.s.token !== token) return false;
    const feed = checkFeed(raw);
    const ok = !!feed && (again || feed.version !== this.ready ? await this.adopt(feed, false, again) : true);
    await this.run(asked, token);
    return ok;
  }

  // ── what marketing asked this TV to do ──
  private async run(cmds: TvCommand[] | undefined, token: string) {
    if (this.stopped || this.s.token !== token) return;
    if (Array.isArray(cmds)) for (const c of cmds) if (!this.todo.some((x) => x.id === c.id)) this.todo.push(c);
    if (this.doing) return;             // the ones just added are done after the one that is being done
    this.doing = true;
    let restart = false;
    try {
      while (this.todo.length) {
        // starting the player again comes last: it would take the other requests with it
        const at = this.todo.findIndex((c) => c.kind !== 'RESTART');
        const [c] = this.todo.splice(Math.max(0, at), 1);
        let ok = true; let note = ''; let shot: string | undefined;
        try {
          if (c.kind === 'SYNC') ok = await this.again(false);
          else if (c.kind === 'CLEAR') ok = await this.again(true);
          else if (c.kind === 'SHOT' && this.d.shot) shot = await this.d.shot();
          else if (c.kind !== 'RESTART' || !this.d.restart) { ok = false; note = 'NOT_SUPPORTED'; }
          if (!ok && !note) note = 'ERROR';
        } catch { ok = false; note = 'ERROR'; }
        if (this.stopped || this.s.token !== token) return;
        // the answer goes out before the player starts again, or it would never be given
        await this.d.net.done(token, c.id, { ok, ...(note ? { note } : {}), ...(shot ? { shot } : {}) }).catch(() => {});
        if (this.stopped || this.s.token !== token) return;
        if (ok && c.kind === 'RESTART') restart = true;
      }
      if (restart) { await this.keepLog(); this.d.restart?.(); }
    } finally { this.doing = false; }
  }
  // Reads the content again and checks every file on the TV; with `clear` the kept files are deleted first and all come again.
  // Says whether everything is on the TV afterwards.
  private async again(clear: boolean): Promise<boolean> {
    await this.getting?.catch(() => false); // files are coming: let that end first
    if (clear) {
      this.drop('item');
      this.uris.clear(); this.bad.clear(); this.ready = null; this.showing = null; this.pid = undefined;
      await this.d.files.tidy([]);
      if (this.s.feed) this.waitWith(this.s.feed, 0, 0); else this.show({ kind: 'idle', why: 'loading', screen: null, done: 0, total: 0 });
    }
    return this.loadFeed(true);
  }

  // An urgent message in words, when it is time for one: shown, and true.
  private words(f: TvFeed): boolean {
    const u = urgentNow(f, this.clock());
    if (!u || u.playlist) return false;
    const v = this.view; const title = u.title || ''; const body = u.body || ''; const rotate = f.screen.rotate || 0;
    this.what = { p: 0, m: 0, c: 0, u: u.id };
    if (!(v.kind === 'text' && v.id === u.id && v.title === title && v.body === body && v.rotate === rotate)) this.show({ kind: 'text', id: u.id, title, body, rotate, screen: f.screen });
    return true;
  }
  // Files are still to come: the screen says so, but in its closed hours it stays black, and an urgent message in words
  // needs no file. While nothing can play yet this is looked at again now and then, for the hours may begin or end, and
  // the message with them, before the files are there.
  private waitWith(set: TvFeed, done: number, total: number) {
    const feed = this.newest(set);
    const why = closedNow(feed, this.clock()) ? 'closed' : 'loading';
    if (!this.words(feed) && (why === 'loading' || !(this.view.kind === 'idle' && this.view.why === 'closed'))) this.show({ kind: 'idle', why, screen: feed.screen, done, total });
    if (!this.ready) this.at('item', 15e3, () => { if (!this.ready && !this.off) this.waitWith(set, done, total); });
  }
  // A feed that is not the last one heard of takes the urgent message of the last one.
  private newest(feed: TvFeed): TvFeed { return this.waiting ? { ...feed, urgent: this.waiting.urgent ?? null } : feed; }
  // An urgent message does not wait for the files of the content that came with it: what plays now takes it over (or
  // stops showing one that was stopped) at once. One with a picture or a playlist follows when its files are there.
  private hear(feed: TvFeed) {
    const f = this.s.feed;
    if (!f || !this.ready || feed.version === this.ready || JSON.stringify(f.urgent ?? null) === JSON.stringify(feed.urgent ?? null)) return;
    this.s.feed = { ...f, urgent: feed.urgent ?? null };
    if (!this.off && duePlaylist(this.s.feed, this.clock()) !== this.pid) this.next();
  }

  // Every file of a feed on the TV first; only then is the new feed played, so the screen never goes black.
  // Says whether the feed is what the TV has now.
  private adopt(feed: TvFeed, saved: boolean, recheck = false): Promise<boolean> {
    if (!saved) this.hear(feed);
    if (this.preparing) { this.waiting = feed; return recheck && this.getting ? this.getting : Promise.resolve(false); } // one set at a time; the newest one waits
    this.preparing = true;
    this.getting = this.prepare(feed, saved, recheck);
    return this.getting;
  }
  private async prepare(feed: TvFeed, saved: boolean, recheck: boolean): Promise<boolean> {
    const token = this.s.token;
    let ok = false;
    try {
      const all = Object.values(feed.media);
      const missing: TvMedia[] = [];
      const uris = new Map<string, string>();
      for (const m of all) {
        // asked to check again: the TV's memory of a file is not enough, the file itself is looked at
        const uri = (recheck ? null : this.uris.get(m.key)) ?? await this.d.files.have(m).catch(() => null);
        if (uri) uris.set(m.key, uri); else missing.push(m);
      }
      this.want = { ready: all.length - missing.length, total: all.length };
      if (missing.length && token) {
        const quiet = !!this.ready && (this.view.kind === 'playing' || this.view.kind === 'text' || (this.view.kind === 'idle' && this.view.why === 'closed')); // closed hours stay black, and an urgent text stays, while files come
        const progress = (done: number) => { if (!quiet && !this.off) this.waitWith(feed, done, missing.length); };
        progress(0);
        let links: TvLinks | null = null;
        for (let i = 0; i < missing.length; i += 1) {
          const m = missing[i];
          if (!links?.links[m.key]) links = await this.d.net.links(token, missing.slice(i, i + 40).map((x) => x.key));
          const urls = links.links[m.key];
          if (!urls || urls.length !== m.parts) throw new TvError(404, 'The file is not offered');
          uris.set(m.key, await this.d.files.fetch(m, urls, token));
          if (this.stopped || this.s.token !== token) return false;
          this.want.ready += 1;
          progress(i + 1);
        }
      } else if (missing.length) return false;
      if (this.stopped || this.s.token !== token) return false;
      const changed = this.ready !== feed.version || this.pid === undefined;
      if (this.ready !== feed.version) this.bad.clear();
      this.problem = [...this.bad.values()].some((n) => n > 1) ? 'CANNOT_SHOW' : '';
      this.s.feed = this.newest(feed); this.ready = feed.version;
      for (const [k, u] of uris) this.uris.set(k, u);
      for (const k of [...this.uris.keys()]) if (!uris.has(k)) this.uris.delete(k);
      if (!saved) await this.save();
      if (changed || this.view.kind !== 'playing') { this.pid = undefined; if (!this.off) this.next(); }
      if (!saved) this.d.files.tidy(all).catch(() => {});
      ok = true;
    } catch (e) {
      // a file did not arrive: keep playing what there is, and try again at the next look
      this.problem = problemOf(e) || this.problem;
      if (e instanceof TvError && token) await this.refused(e, token);
    } finally {
      this.preparing = false;
      const w = this.waiting; this.waiting = null;
      if (w && !this.stopped && this.s.token === token && w.version !== this.ready) ok = await this.adopt(w, false);
    }
    return ok;
  }

  // ── playing ──
  private next() {
    this.drop('item');
    const f = this.s.feed;
    if (!f || !this.ready || this.off) return;
    const { pid, c, u } = due(f, this.clock());
    if (pid !== this.pid) { this.pid = pid; this.idx = 0; }
    if (closedNow(f, this.clock())) {
      // closed hours: black, and the files stay where they are; the report goes on, so the office sees the TV is alive
      this.showing = null;
      if (!(this.view.kind === 'idle' && this.view.why === 'closed')) this.show({ kind: 'idle', why: 'closed', screen: f.screen, done: 0, total: 0 });
      return this.at('item', 15e3, () => this.next());
    }
    // it stays until its end time (the look every few seconds notices that)
    if (this.words(f)) { this.showing = null; return this.at('item', 15e3, () => this.next()); }
    const pl = pid ? f.playlists[pid] : null;
    if (!pl || !pl.items.length) {
      this.showing = null;
      this.show({ kind: 'idle', why: 'empty', screen: f.screen, done: 0, total: 0 });
      return this.at('item', 15e3, () => this.next());
    }
    // the next item whose file is on the TV; one that is not (yet) is passed over
    let item = pl.items[0]; let m: TvMedia | undefined; let uri: string | undefined;
    for (let n = 0; n < pl.items.length && !uri; n += 1) {
      item = pl.items[this.idx % pl.items.length];
      this.idx = (this.idx + 1) % pl.items.length;
      m = f.media[item.media_id];
      uri = m && this.uris.get(m.key);
    }
    if (!m || !uri) {
      this.showing = null;
      this.show({ kind: 'idle', why: 'loading', screen: f.screen, done: 0, total: 0 });
      return this.at('item', 15e3, () => this.next());
    }
    this.what = { p: Number(pid) || 0, m: item.media_id, c, u };
    // the same picture again (a playlist of one picture) stays as it is; a video is started over by a new turn
    // (unless the screen was turned meanwhile: the picture is then shown again, the new way up)
    if (m.kind === 'IMAGE' && this.showing === m.key && this.view.kind === 'playing' && this.view.rotate === (f.screen.rotate || 0)) { this.log.stay(this.what); return this.at('item', item.seconds * 1e3, () => this.next()); }
    this.turn += 1; this.showing = m.key;
    this.show({ kind: 'playing', turn: this.turn, media: m, uri, seconds: item.seconds, rotate: f.screen.rotate || 0, screen: f.screen });
    this.at('item', m.kind === 'IMAGE' ? item.seconds * 1e3 : VIDEO_GUARD_MS, () => this.next());
  }
  /** The screen says the video of this turn has ended. */
  videoEnded(turn: number) { if (turn === this.turn && this.view.kind === 'playing') this.next(); }
  /** The screen says the picture or video of this turn could not be shown: the next one plays, and the file is fetched once more. */
  mediaFailed(turn: number) {
    if (turn !== this.turn || this.view.kind !== 'playing') return;
    const m = this.view.media;
    const times = (this.bad.get(m.key) ?? 0) + 1;
    this.bad.set(m.key, times);
    if (times > 1) this.problem = 'CANNOT_SHOW';
    this.uris.delete(m.key);
    this.showing = null; this.log.failed();
    this.at('item', 1e3, () => this.next());
    // a file broken on the way is fetched again, once; a file this TV cannot show at all is left out until the content changes
    const feed = this.s.feed;
    if (times === 1 && feed) void this.d.files.drop(m).catch(() => {}).then(() => { if (!this.stopped && this.s.feed === feed) return this.adopt(feed, true); });
  }
  /** How long a video really is, once the screen knows: the safety timer then waits only a little longer than that. */
  videoLength(turn: number, seconds: number) {
    if (turn === this.turn && this.view.kind === 'playing' && this.view.media.kind === 'VIDEO' && seconds > 0) this.at('item', (seconds + 15) * 1e3, () => this.next());
  }

  /** The person chose to use this device as a person again: the link is forgotten on this device. */
  async leave() {
    this.stop();
    await this.dropLog();
    this.s = { ...EMPTY_SAVED };
    // what this engine remembered about the files goes with them: linked again, it fetches them before it plays
    this.uris.clear(); this.bad.clear(); this.showing = null; this.idx = 0;
    await this.d.store.clear().catch(() => {});
    await this.d.files.tidy([]).catch(() => {});
    void this.d.updater?.clear();
  }
}
