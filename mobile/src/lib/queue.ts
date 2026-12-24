// Driver actions that could not be sent (no signal) wait here and are sent again later, in order.
// Each action belongs to the person who made it: it stays on the phone when their session ends or they sign out, and is
// sent when that same person signs in again, never as someone else.
// Pure logic with the storage and the sender passed in, so it can be tested without a phone.

export interface QueuedAction { id: string; method: 'POST' | 'PUT'; path: string; body: unknown; label: string; at: string; user?: number }
export interface Store { get(): Promise<QueuedAction[]>; set(list: QueuedAction[]): Promise<void> }
export type Send = (a: QueuedAction) => Promise<void>; // throws { status } like ApiError; status 0 = offline

export interface FlushResult { sent: QueuedAction[]; refused: { action: QueuedAction; message: string }[]; left: number }

// Sends what is waiting, oldest first. Stops at the first action that still cannot reach the server, so
// "Loaded" always arrives before the "Delivered" that depends on it.
// A refusal that says the action is already done ("Already marked delivered" after a resend whose first answer
// was lost) counts as sent. Any other refusal, including other conflicts such as a cancelled task or an order
// reassigned to another driver, is dropped and reported so the driver can see it.
// A 401 means the session has ended: nothing is dropped, everything waits for the next sign-in.
// Only the actions processed here are removed: anything added while this was sending stays in the queue.
// Whose action it is. One saved by an older version of the app has no name on it and goes to whoever is signed in.
export const mine = (list: QueuedAction[], user?: number) => list.filter((a) => a.user === undefined || a.user === user);

export async function flush(store: Store, send: Send, user?: number): Promise<FlushResult> {
  const list = mine(await store.get(), user);
  const out: FlushResult = { sent: [], refused: [], left: 0 };
  let i = 0;
  for (; i < list.length; i++) {
    const a = list[i];
    try {
      await send(a);
      out.sent.push(a);
    } catch (e) {
      const status = (e as { status?: number }).status ?? 0;
      if (status === 0 || status === 401 || status >= 500) break; // try again later, or after signing in again
      if (status === 409 && ALREADY_DONE.has((e as Error).message)) out.sent.push(a);
      else out.refused.push({ action: a, message: (e as Error).message });
    }
  }
  const processed = new Set(list.slice(0, i).map((a) => a.id));
  const rest = (await store.get()).filter((a) => !processed.has(a.id));
  await store.set(rest);
  out.left = mine(rest, user).length;
  return out;
}

// Server messages (spicymeal-wms/src/services.js) that mean the action had already been recorded.
const ALREADY_DONE = new Set(['Already marked delivered', 'Task is already done']);

export async function enqueue(store: Store, a: Omit<QueuedAction, 'id' | 'at'>, now = new Date()): Promise<QueuedAction> {
  const full: QueuedAction = { ...a, id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`, at: now.toISOString() };
  await store.set([...(await store.get()), full]);
  return full;
}

// What the driver sees while actions wait: the saved route with those actions already applied.
type Stage = 'TO_LOAD' | 'ON_THE_WAY' | 'DELIVERED';
interface PartLike { warehouse_id: number; order_id: number; order_date: string; stage: Stage }
interface RouteLike { pickups: { warehouse_id: number; order_date: string }[]; stops: { branch_id: number; order_date: string; order_ids: number[]; stage: Stage; delivered_at: string | null; parts: PartLike[] }[] }
// A route saved by an older app (before stops came with their sections) has stops without parts: not shown offline.
export const isStopRoute = (d: unknown): boolean => {
  const r = d as { pickups?: unknown; stops?: { parts?: unknown }[] } | null;
  return !!r && Array.isArray(r.pickups) && Array.isArray(r.stops) && r.stops.every((s) => Array.isArray(s?.parts));
};
const stageOf = (parts: PartLike[]): Stage => (parts.some((p) => p.stage === 'TO_LOAD') ? 'TO_LOAD' : parts.every((p) => p.stage === 'DELIVERED') ? 'DELIVERED' : 'ON_THE_WAY');
export function applyPending<R extends RouteLike>(route: R, pending: QueuedAction[]): R {
  const r: R = { ...route, pickups: [...route.pickups], stops: route.stops.map((s) => ({ ...s, parts: s.parts.map((p) => ({ ...p })) })) };
  for (const a of pending) {
    const load = /^\/api\/driver\/pickup$/.test(a.path) ? (a.body as { source: number; date: string }) : null;
    if (load) {
      r.pickups = r.pickups.filter((p) => !(p.warehouse_id === load.source && p.order_date === load.date));
      for (const s of r.stops) for (const p of s.parts) if (p.stage === 'TO_LOAD' && p.warehouse_id === load.source && p.order_date === load.date) p.stage = 'ON_THE_WAY';
    }
    // delivered: a whole stop (branch and day), or one order (the older way)
    const stop = /^\/api\/driver\/stops\/delivered$/.test(a.path) ? (a.body as { branch_id: number; date: string }) : null;
    const one = /^\/api\/driver\/orders\/(\d+)\/delivered$/.exec(a.path);
    for (const s of r.stops) {
      const hit = stop ? s.branch_id === stop.branch_id && s.order_date === stop.date : one ? s.order_ids.includes(Number(one[1])) : false;
      if (hit) { for (const p of s.parts) if (p.stage === 'ON_THE_WAY' && (!one || p.order_id === Number(one[1]))) p.stage = 'DELIVERED'; s.delivered_at = a.at; }
    }
  }
  for (const s of r.stops) { s.stage = stageOf(s.parts); if (s.stage !== 'DELIVERED') s.delivered_at = route.stops.find((x) => x.branch_id === s.branch_id && x.order_date === s.order_date)?.delivered_at ?? null; }
  return r;
}
