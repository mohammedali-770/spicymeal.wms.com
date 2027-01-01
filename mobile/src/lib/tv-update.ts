// TV mode: the app on a branch TV keeps itself up to date from the ERP (spicymeal-wms/src/msapp.js), with no app store.
// The answer to each report names the newest version. The TV downloads it at night, or in the closed hours of its screen,
// and installs it then. Android 12 and later let an app replace itself without a question; on an older TV somebody
// presses OK once, from "Search for updates" behind the Back button.
// Only the install file for TVs can do this (it alone holds the permission, see TV.md); a build from Google Play is
// updated by Google Play. Plain TypeScript with the network, the files and Android handed in, so node can test it.
import { TvError, riyadhNow } from './tv-core.ts';

export interface TvAppNews { code: number; version: string }
export interface TvAppFile extends TvAppNews { key: string; size: number; parts: number; part_size: number; sums: string[] }
export interface TvAppOffer { app: TvAppFile | null; urls?: string[]; expires_in?: number }
/** What Android says about this app: its build number, whether it may install updates at all, whether it may do so without
 *  a question, and how the last try ended (ASK: Android wants a person's OK). */
export interface TvAppInfo { code: number; can: boolean; silent: boolean; last: { code: number; how: 'ASK' | 'FAILED' } | null }
/** What the TV tells the ERP: updates itself, needs an OK on the TV, tried and could not, or Google Play does it. */
export type TvAppSays = 'AUTO' | 'HAND' | 'FAILED' | 'PLAY';
export interface TvUpdateSaved { code: number; since: number; tries: number }
export type TvUpdateView =
  | { kind: 'none' }                                   // this build cannot update itself
  | { kind: 'idle' } | { kind: 'looking' } | { kind: 'newest' }
  | { kind: 'found'; version: string; auto: boolean }  // auto: it installs by itself at night
  | { kind: 'getting'; version: string; percent: number }
  | { kind: 'installing'; version: string }
  | { kind: 'failed'; why: 'offline' | 'room' | 'other' };

export interface TvUpdateDeps {
  now(): number;
  /** null where there is nothing to update (iPhone, the web, a build without the module). */
  info(): Promise<TvAppInfo | null>;
  /** May the app open itself after it was replaced? If not, it only updates while somebody is there. */
  mayOpen(): Promise<boolean>;
  offer(token: string): Promise<TvAppOffer>;
  files: {
    have(app: TvAppFile): Promise<string | null>;
    /** Downloads the parts that are still missing; `part` hears how many are there and says whether to go on. */
    fetch(app: TvAppFile, urls: string[], part: (done: number) => boolean): Promise<string>;
    clear(): Promise<void>;
  };
  /** Hands the file to Android. When it works the app is closed; how else it ended is in info().last. */
  install(uri: string, byHand: boolean): Promise<void>;
  store: { load(): Promise<TvUpdateSaved | null>; save(s: TvUpdateSaved): Promise<void> };
}

const NIGHT = ['04:00', '06:00'] as const;   // Riyadh time
const WAIT_MS = 24 * 3600e3;                 // a TV that is off at night gets the file after a day, whatever the hour
const START_MS = 10 * 60e3;                  // just switched on: a moment to install what is already there
const TRIES = 3;

/** What came from the ERP is only used when it has the right shape. */
export function checkOffer(o: TvAppOffer | null | undefined): TvAppOffer {
  const a = o?.app;
  const ok = !!a && Number.isInteger(a.code) && a.code > 0 && typeof a.version === 'string' && /^[0-9a-f]{16,64}$/.test(a.key) && a.size > 0 && a.part_size > 0
    && a.parts === Math.ceil(a.size / a.part_size) && Array.isArray(a.sums) && a.sums.length === a.parts && a.sums.every((x) => /^[0-9a-f]{64}$/.test(x))
    && Array.isArray(o?.urls) && o.urls.length === a.parts && o.urls.every((u) => typeof u === 'string');
  return ok ? o : { app: null };
}

/** "1.0.0 (4)": two versions often differ only in their build number. */
const named = (a: TvAppNews) => `${a.version} (${a.code})`;

export class TvUpdater {
  view: TvUpdateView = { kind: 'none' };
  /** Said with each report, the first one too; null where Android cannot be asked. */
  says: TvAppSays | null = null;
  private listeners = new Set<() => void>();
  private born: number;
  private getting: Promise<string> | null = null;
  private turn = 0;            // moves when the TV is unlinked: what was under way then stops
  private busy = false;        // one automatic round at a time
  private byHand = false;      // somebody stands at the TV with the menu: nothing happens by itself meanwhile
  private d: TvUpdateDeps;
  constructor(d: TvUpdateDeps) { this.d = d; this.born = d.now(); }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  current = () => this.view;
  private show(v: TvUpdateView) { this.view = v; for (const fn of this.listeners) fn(); }

  /** Asks Android what this build can do, so the menu knows whether to offer the search. */
  async start() {
    const i = await this.d.info().catch(() => null);
    if (i) this.says = i.can ? await this.alone(i, 0, 0) : 'PLAY';
    if (i?.can && this.view.kind === 'none') this.show({ kind: 'idle' });
  }

  // can this version be installed with nobody there?
  private async alone(i: TvAppInfo, code: number, tries: number): Promise<TvAppSays> {
    if (!i.silent || (i.last?.code === code && i.last.how === 'ASK') || !(await this.d.mayOpen().catch(() => false))) return 'HAND';
    return tries >= TRIES ? 'FAILED' : 'AUTO';
  }

  /** The newest version, as the answer to a report named it (every five minutes). `t` is the ERP's time, `closed` whether
   *  the screen is in its closed hours. Downloads and installs when the time is right. */
  async heard(news: TvAppNews | null | undefined, token: string, t: number, closed: boolean): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const turn = this.turn;
    try {
      const i = await this.d.info();
      if (!i) return;
      if (!i.can) { this.says = 'PLAY'; return; }
      if (this.view.kind === 'none') this.show({ kind: 'idle' });
      if (!news || !(news.code > i.code)) {
        this.says = await this.alone(i, 0, 0);
        if (this.view.kind === 'found') this.show({ kind: 'idle' });
        if (!this.byHand && !this.getting) await this.d.files.clear();
        return;
      }
      let s = await this.d.store.load().catch(() => null);
      if (s?.code !== news.code) { s = { code: news.code, since: t, tries: 0 }; await this.d.store.save(s); }
      this.says = await this.alone(i, news.code, s.tries);
      if (this.turn !== turn) return;
      if (!this.byHand && (this.view.kind === 'idle' || this.view.kind === 'newest' || this.view.kind === 'found')) this.show({ kind: 'found', version: named(news), auto: this.says === 'AUTO' });
      const { time } = riyadhNow(t);
      const quiet = closed || (time >= NIGHT[0] && time < NIGHT[1]);
      const started = this.d.now() - this.born < START_MS;
      if (this.byHand || this.getting || s.tries >= TRIES || !(quiet || started || t - s.since > WAIT_MS)) return;
      // the first minutes after a start are for installing what is there already, not for a large download
      const o = checkOffer(await this.d.offer(token));
      if (!o.app || o.app.code <= i.code || this.turn !== turn) return;
      let uri = await this.d.files.have(o.app);
      if (!uri) {
        if (!quiet && !(t - s.since > WAIT_MS)) return;
        try { uri = await this.get(o, false); } catch (e) {
          // no internet: the parts that came are kept, and the rest follows. A damaged file or a full TV is a failed try.
          if (e instanceof TvError && (e.status === 422 || e.status === 507)) await this.d.store.save({ ...s, tries: s.tries + 1 });
          return;
        }
        if (!quiet) return;   // it came during the day: installed at night, or when the TV is next switched on
      }
      if (this.byHand || this.turn !== turn || this.says !== 'AUTO') return;
      await this.d.store.save({ ...s, tries: s.tries + 1 });   // before it, for the app is closed when it works
      await this.d.install(uri, false);
    } catch { /* the TV plays on; the next report tries again */ } finally { this.busy = false; }
  }

  // one download at a time, whoever asked for it
  private get(o: TvAppOffer, show: boolean): Promise<string> {
    const app = o.app!; const turn = this.turn;
    this.getting ??= this.d.files.fetch(app, o.urls!, (done) => {
      if (this.byHand && this.turn === turn) this.show({ kind: 'getting', version: named(app), percent: Math.floor((done / app.parts) * 100) });
      return this.turn === turn;
    }).finally(() => { this.getting = null; });
    if (show) this.show({ kind: 'getting', version: named(app), percent: 0 });
    return this.getting;
  }
  private fail(e: unknown) {
    const s = e instanceof TvError ? e.status : -1;
    this.show({ kind: 'failed', why: s === 0 ? 'offline' : s === 507 ? 'room' : 'other' });
  }

  /** "Search for updates" on the TV. */
  async search(token: string | null): Promise<void> {
    if (this.view.kind === 'none' || this.view.kind === 'looking' || this.byHand || !token) return;
    const turn = this.turn;
    this.show({ kind: 'looking' });
    try {
      const i = await this.d.info(); const { app } = checkOffer(await this.d.offer(token));
      if (this.turn !== turn) return;
      if (i && app && app.code > i.code) this.show({ kind: 'found', version: named(app), auto: false });
      else this.show({ kind: 'newest' });
    } catch (e) { if (this.turn === turn) this.fail(e); }
  }
  /** "Update now" on the TV: downloads what is missing and hands it to Android, which may ask for an OK. */
  async update(token: string | null): Promise<void> {
    if (this.view.kind !== 'found' || this.byHand || !token) return;
    const turn = this.turn;
    this.byHand = true;
    this.show({ kind: 'looking' });
    try {
      const o = checkOffer(await this.d.offer(token));
      if (this.turn !== turn) return;
      if (!o.app) { this.show({ kind: 'newest' }); return; }
      const uri = (await this.d.files.have(o.app)) ?? await this.get(o, true);
      if (this.turn !== turn) return;
      this.show({ kind: 'installing', version: named(o.app) });
      await this.d.install(uri, true);
    } catch (e) { if (this.turn === turn) this.fail(e); } finally { this.byHand = false; }
  }
  /** The app is in front again after Android asked: still the old version, so it was refused or did not work. */
  async back(): Promise<void> {
    if (this.view.kind !== 'installing') return;
    const { version } = this.view;
    const i = await this.d.info().catch(() => null);
    if (this.view.kind !== 'installing') return;
    this.show(i?.last?.how === 'FAILED' ? { kind: 'failed', why: 'other' } : { kind: 'found', version, auto: false });
  }

  /** The TV is no longer a menu screen: nothing is fetched any more, and the file goes. */
  async clear(): Promise<void> {
    this.turn += 1;
    if (this.view.kind !== 'none') this.show({ kind: 'idle' });
    await this.getting?.catch(() => {});
    await this.d.files.clear().catch(() => {});
  }
}
