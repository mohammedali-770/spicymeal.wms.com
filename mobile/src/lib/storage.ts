// Small on-phone storage: the secure keychain for the sign-in token, SQLite for cached screens and the queue.
import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';
import type { Outbox, OutboxStore } from './pos-core';
import type { QueuedAction, Store } from './queue';

const TOKEN = 'spicymeal.token';
export const secure = {
  getToken: () => SecureStore.getItemAsync(TOKEN),
  setToken: (t: string) => SecureStore.setItemAsync(TOKEN, t, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clearToken: () => SecureStore.deleteItemAsync(TOKEN),
};

export const prefs = {
  async get(key: string): Promise<string | null> { return Storage.getItemAsync(`pref.${key}`); },
  async set(key: string, value: string) { await Storage.setItemAsync(`pref.${key}`, value); },
};

// Last answer of a screen, kept so it can be shown with no signal.
export const cache = {
  async get<T>(key: string): Promise<{ at: string; data: T } | null> {
    const v = await Storage.getItemAsync(`cache.${key}`);
    return v ? JSON.parse(v) : null;
  },
  async set(key: string, data: unknown) { await Storage.setItemAsync(`cache.${key}`, JSON.stringify({ at: new Date().toISOString(), data })); },
  // the waiting actions (queueStore) are not a copy of anything on the server, so signing out must not delete them
  async clear() { for (const k of await Storage.getAllKeysAsync()) if (k.startsWith('cache.')) await Storage.removeItemAsync(k); },
};

export const queueStore: Store = {
  async get() { const v = await Storage.getItemAsync('queue'); return v ? (JSON.parse(v) as QueuedAction[]) : []; },
  async set(list) { await Storage.setItemAsync('queue', JSON.stringify(list)); },
};

// The branch POS till. Its key (from linking the iPad) goes in the keychain. Its menu, cashiers and the sales not yet
// sent are kept under pos.*, which signing out does not clear: a sale must never be lost.
const TILL_KEY = 'spicymeal.pos.key';
export const tillKey = {
  get: () => SecureStore.getItemAsync(TILL_KEY),
  set: (k: string) => SecureStore.setItemAsync(TILL_KEY, k, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync(TILL_KEY),
};
// The iPad's own ZATCA signing key (it never leaves the iPad).
const ZATCA_KEY = 'spicymeal.pos.zatca';
export const zatcaKey = {
  get: () => SecureStore.getItemAsync(ZATCA_KEY),
  set: (k: string) => SecureStore.setItemAsync(ZATCA_KEY, k, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }),
  clear: () => SecureStore.deleteItemAsync(ZATCA_KEY),
};
export const posData = {
  async get<T>(key: string): Promise<T | null> { const v = await Storage.getItemAsync(`pos.${key}`); return v ? (JSON.parse(v) as T) : null; },
  async set(key: string, value: unknown) { await Storage.setItemAsync(`pos.${key}`, JSON.stringify(value)); },
  async remove(key: string) { await Storage.removeItemAsync(`pos.${key}`); },
};
export const posOutbox: OutboxStore = {
  async get() { return (await posData.get<Outbox>('outbox')) ?? { shifts: [], orders: [], refused: [] }; },
  async set(o) { await posData.set('outbox', o); },
};

// TV mode (this app playing a menu screen on a branch TV). The TV's key goes in the keychain; what it plays and
// its settings are kept under tv.*, which signing out does not touch.
const TV_KEY = 'spicymeal.tv.key';
export const tvKey = {
  get: () => SecureStore.getItemAsync(TV_KEY),
  set: (k: string) => SecureStore.setItemAsync(TV_KEY, k),
  clear: () => SecureStore.deleteItemAsync(TV_KEY),
};
export const tvData = {
  async get<T>(key: string): Promise<T | null> { const v = await Storage.getItemAsync(`tv.${key}`); return v ? (JSON.parse(v) as T) : null; },
  async set(key: string, value: unknown) { await Storage.setItemAsync(`tv.${key}`, JSON.stringify(value)); },
  async remove(key: string) { await Storage.removeItemAsync(`tv.${key}`); },
};
