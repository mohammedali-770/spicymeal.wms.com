// Web version of storage.ts (the browser preview): the browser's own storage instead of the keychain and SQLite.
import type { QueuedAction, Store } from './queue';

const ls = () => globalThis.localStorage;
const TOKEN = 'spicymeal.token';
export const secure = {
  getToken: async () => ls().getItem(TOKEN),
  setToken: async (t: string) => ls().setItem(TOKEN, t),
  clearToken: async () => ls().removeItem(TOKEN),
};

export const prefs = {
  async get(key: string): Promise<string | null> { return ls().getItem(`pref.${key}`); },
  async set(key: string, value: string) { ls().setItem(`pref.${key}`, value); },
};

export const cache = {
  async get<T>(key: string): Promise<{ at: string; data: T } | null> {
    const v = ls().getItem(`cache.${key}`);
    return v ? JSON.parse(v) : null;
  },
  async set(key: string, data: unknown) { ls().setItem(`cache.${key}`, JSON.stringify({ at: new Date().toISOString(), data })); },
  async clear() {
    for (const k of Object.keys(ls())) if (k.startsWith('cache.') || k === 'queue') ls().removeItem(k);
  },
};

export const queueStore: Store = {
  async get() { const v = ls().getItem('queue'); return v ? (JSON.parse(v) as QueuedAction[]) : []; },
  async set(list) { ls().setItem('queue', JSON.stringify(list)); },
};
