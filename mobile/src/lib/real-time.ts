// The real time, never the phone's clock (anyone can change that in Settings). The server's time is the real time; the
// phone only measures how long has passed, with a count that changing the clock does not move (steady-clock.ts).
// Pure logic, so it can be tested without a phone.

export interface Tick { ms: number; boot: string } // ms since the phone started; boot changes when it restarts

// How long ago `then` was, or null when it cannot be known (the phone was restarted, or there is no count).
export function msSince(then: Tick | null | undefined, now: Tick | null): number | null {
  if (!then || !now || then.boot !== now.boot || now.ms < then.ms) return null;
  return Math.round(now.ms - then.ms);
}

// The server's time, taken from its last answer and moved forward by the count.
let anchor: { server: number; tick: Tick } | null = null;
export function heardServer(date: string | null, tick: Tick | null) {
  const server = date ? Date.parse(date) : NaN;
  if (tick && Number.isFinite(server)) anchor = { server, tick };
}
export function realNow(tick: Tick | null): number | null {
  const gone = msSince(anchor?.tick, tick);
  return anchor && gone !== null ? anchor.server + gone : null;
}

export const PUNCH_PATH = '/api/hr/me/punch';
// What is really sent for an action, at the moment it is sent: a waiting punch says how long ago it was pressed. With no
// waited_ms (the phone was restarted in between) the server refuses it, because its real time cannot be known.
export function sendBody(path: string, body: unknown, now: Tick | null): unknown {
  if (path !== PUNCH_PATH || !(body as { offline?: boolean } | null)?.offline) return body;
  const { pressed, ...rest } = body as { pressed?: Tick | null };
  const waited = msSince(pressed, now);
  return waited === null ? rest : { ...rest, waited_ms: waited };
}
