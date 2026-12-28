// A fault in the app's own code is told to the server, at most three times each time the app runs: what kind it was, never what
// is on the screen. Administrators see it on the website under Settings, System health (spicymeal-wms/src/problems.js).
import { api } from './api';

type Handler = (e: unknown, fatal?: boolean) => void;
let sent = 0, watching = false;
export function watchProblems() {
  const g = (globalThis as { ErrorUtils?: { getGlobalHandler(): Handler; setGlobalHandler(h: Handler): void } }).ErrorUtils;
  if (!g || watching) return;
  watching = true;
  const before = g.getGlobalHandler();
  g.setGlobalHandler((e, fatal) => {
    if (sent >= 3) return before(e, fatal);
    sent += 1;
    const err = e as Error | null;
    const done = api('POST', '/api/problem', { app: 'phone', message: `${err?.name ?? 'Error'}: ${err?.message ?? 'unknown'}`.slice(0, 500) }).catch(() => undefined);
    // a fault that ends the app waits a moment, so the message can leave the phone first
    void Promise.race([done, new Promise((r) => setTimeout(r, 1500))]).then(() => before(e, fatal));
  });
}
