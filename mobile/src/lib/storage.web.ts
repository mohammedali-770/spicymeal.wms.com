// Web version of storage.ts (the browser preview): the browser's own storage instead of the keychain and SQLite.
import type { Outbox, OutboxStore } from './pos-core';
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
    for (const k of Object.keys(ls())) if (k.startsWith('cache.')) ls().removeItem(k);
  },
};

export const queueStore: Store = {
  async get() { const v = ls().getItem('queue'); return v ? (JSON.parse(v) as QueuedAction[]) : []; },
  async set(list) { ls().setItem('queue', JSON.stringify(list)); },
};

// The branch POS till (see storage.ts).
const TILL_KEY = 'spicymeal.pos.key';
export const tillKey = {
  get: async () => ls().getItem(TILL_KEY),
  set: async (k: string) => ls().setItem(TILL_KEY, k),
  clear: async () => ls().removeItem(TILL_KEY),
};
// The iPad's own ZATCA signing key (it never leaves the iPad).
const ZATCA_KEY = 'spicymeal.pos.zatca';
export const zatcaKey = {
  get: async () => ls().getItem(ZATCA_KEY),
  set: async (k: string) => ls().setItem(ZATCA_KEY, k),
  clear: async () => ls().removeItem(ZATCA_KEY),
};
export const posData = {
  async get<T>(key: string): Promise<T | null> { const v = ls().getItem(`pos.${key}`); return v ? (JSON.parse(v) as T) : null; },
  async set(key: string, value: unknown) { ls().setItem(`pos.${key}`, JSON.stringify(value)); },
  async remove(key: string) { ls().removeItem(`pos.${key}`); },
};
export const posOutbox: OutboxStore = {
  async get() { return (await posData.get<Outbox>('outbox')) ?? { shifts: [], orders: [], refused: [] }; },
  async set(o) { await posData.set('outbox', o); },
};

// TV mode (see storage.ts).
const TV_KEY = 'spicymeal.tv.key';
export const tvKey = {
  get: async () => ls().getItem(TV_KEY),
  set: async (k: string) => ls().setItem(TV_KEY, k),
  clear: async () => ls().removeItem(TV_KEY),
};
export const tvData = {
  async get<T>(key: string): Promise<T | null> { const v = ls().getItem(`tv.${key}`); return v ? (JSON.parse(v) as T) : null; },
  async set(key: string, value: unknown) { ls().setItem(`tv.${key}`, JSON.stringify(value)); },
  async remove(key: string) { ls().removeItem(`tv.${key}`); },
};
