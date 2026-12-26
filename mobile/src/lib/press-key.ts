// Every save carries a key. Pressed again after no answer, the same save carries the same key, so the server never does it
// twice (spicymeal-wms/src/repeats.js). A save that was answered, or anything typed differently, gets a new key. The answer "already
// saved" keeps the key, so a third press is not a new save either; "may have been saved" keeps it for the minute the person is
// asked to wait (the server has stopped by then), after which pressing again is a new save.
const keys = new Map<string, { key: string; at: number; until?: number }>();
const newKey = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

export function pressKey(method: string, path: string, body: unknown, now = Date.now()): { key: string; answered: (repeat?: unknown, at?: number) => void } {
  for (const [k, v] of keys) if (now - v.at > 15 * 60e3 || (v.until && now > v.until)) keys.delete(k);
  const what = `${method} ${path} ${JSON.stringify(body)}`;
  const old = keys.get(what), key = old?.key ?? newKey();
  if (!/login|password/.test(path)) keys.set(what, { ...old, key, at: now }); // a password is not kept
  const answered = (repeat?: unknown, at = Date.now()) => {
    const mine = keys.get(what);
    if (mine?.key !== key) return;
    if (repeat === 'SAVED') mine.until = undefined;
    else if (repeat === 'UNKNOWN') mine.until ??= at + 60e3; else keys.delete(what);
  };
  return { key, answered };
}
