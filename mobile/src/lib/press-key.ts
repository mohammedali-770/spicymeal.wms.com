// Every save carries a key. Pressed again after no answer, the same save carries the same key, so the server never does it
// twice (spicymeal-wms/src/repeats.js). A save that was answered, or anything typed differently, gets a new key.
const keys = new Map<string, { key: string; at: number }>();
const newKey = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

export function pressKey(method: string, path: string, body: unknown, now = Date.now()): { key: string; answered: () => void } {
  for (const [k, v] of keys) if (now - v.at > 15 * 60e3) keys.delete(k);
  const what = `${method} ${path} ${JSON.stringify(body)}`;
  const key = keys.get(what)?.key ?? newKey();
  if (!/login|password/.test(path)) keys.set(what, { key, at: now }); // a password is not kept
  return { key, answered: () => { if (keys.get(what)?.key === key) keys.delete(what); } };
}
