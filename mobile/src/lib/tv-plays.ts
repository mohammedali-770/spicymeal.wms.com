// TV mode, play log: what this TV showed, how many times and for how long (spicymeal-wms/src/msplays.js keeps it).
// The TV adds up by itself, also without internet: one line for a day, a playlist and a file. It reports the day's
// totals so far and not single plays, so a report that is sent twice, or whose answer got lost, changes nothing.

/** What is on the screen: playlist, file, campaign and urgent message by their numbers; 0 = none. */
export interface PlayWhat { p: number; m: number; c: number; u: number }
/** One line: the day (Riyadh), what, how many times (n), for how many seconds (s), first and last moment. */
export interface PlayLine extends PlayWhat { d: string; n: number; s: number; a: string; z: string }
interface Kept extends PlayLine { ms: number; unsent: boolean }

export const MAX_SENT = 200;      // lines in one report, as the ERP takes them
const MAX_KEPT = 1000;            // a TV that is without internet for weeks keeps the newest lines
const MAX_STEP_MS = 60e3;         // time is added every few seconds; a longer gap means the device was asleep
const dayOf = (t: number) => new Date(t + 3 * 3600e3).toISOString().slice(0, 10);
const keyOf = (l: { d: string } & PlayWhat) => [l.d, l.p, l.m, l.c, l.u].join();
const same = (a: PlayWhat, b: PlayWhat) => a.p === b.p && a.m === b.m && a.c === b.c && a.u === b.u;

export class PlayLog {
  private lines = new Map<string, Kept>();
  private on: PlayWhat | null = null;
  private mark = 0;                // since when the time of what is on has not been added yet
  private clock: () => number;
  constructor(clock: () => number) { this.clock = clock; }

  private line(t: number): Kept {
    const at = { d: dayOf(t), ...this.on! };
    const key = keyOf(at);
    let l = this.lines.get(key);
    if (!l) { l = { ...at, n: 0, s: 0, ms: 0, a: new Date(t).toISOString(), z: '', unsent: true }; this.lines.set(key, l); }
    l.z = new Date(t).toISOString(); l.unsent = true;
    return l;
  }
  /** Adds the time that has passed to what is on. */
  tick() {
    const t = this.clock();
    if (this.on) {
      const passed = Math.min(Math.max(0, t - this.mark), MAX_STEP_MS);
      if (passed) {
        const l = this.line(t);
        l.ms += passed; l.s = Math.floor(l.ms / 1e3);
        if (!l.n) l.n = 1;          // still on when a new day began: on that day it was shown too
      }
    }
    this.mark = t;
  }
  /** Something comes on the screen (the same video once more counts as once more). */
  start(what: PlayWhat) { this.tick(); this.on = { ...what }; this.line(this.clock()).n += 1; }
  /** What is on stays; it counts again only when the reason is another one now. */
  stay(what: PlayWhat) { if (this.on && same(this.on, what)) this.tick(); else this.start(what); }
  /** Nothing is on any more. */
  end() { this.tick(); this.on = null; }
  /** What just came on could not be shown: it does not count. */
  failed() { if (this.on) { const l = this.line(this.clock()); l.n = Math.max(0, l.n - 1); } this.on = null; }

  /** The lines the ERP does not have yet, the oldest day first. */
  unsent(): PlayLine[] {
    return [...this.lines.values()].filter((l) => l.unsent && l.n > 0).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)).slice(0, MAX_SENT)
      .map(({ d, p, m, c, u, n, s, a, z }) => ({ d, p, m, c, u, n, s, a, z }));
  }
  /** The ERP has these lines. A day that is over and was sent is forgotten. */
  sent(lines: PlayLine[]) {
    for (const x of lines) { const l = this.lines.get(keyOf(x)); if (l && l.n === x.n && l.s === x.s) l.unsent = false; }
    const today = dayOf(this.clock());
    for (const [k, l] of this.lines) if ((!l.unsent || !l.n) && l.d < today) this.lines.delete(k);
  }
  clear() { this.lines.clear(); this.on = null; }
  save(): unknown {
    const all = [...this.lines.values()].sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
    for (const l of all.splice(MAX_KEPT)) this.lines.delete(keyOf(l));
    return all;
  }
  load(kept: unknown) {
    if (!Array.isArray(kept)) return;
    for (const l of kept as Kept[]) {
      if (l && typeof l === 'object' && typeof l.d === 'string' && [l.p, l.m, l.c, l.u, l.n, l.s, l.ms].every((v) => Number.isFinite(v))) this.lines.set(keyOf(l), { ...l });
    }
  }
}
