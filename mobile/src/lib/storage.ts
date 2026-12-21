// Small on-phone storage: the secure keychain for the sign-in token, SQLite for cached screens and the queue.
import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';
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
  async clear() { for (const k of await Storage.getAllKeysAsync()) if (k.startsWith('cache.') || k === 'queue') await Storage.removeItemAsync(k); },
};

export const queueStore: Store = {
  async get() { const v = await Storage.getItemAsync('queue'); return v ? (JSON.parse(v) as QueuedAction[]) : []; },
  async set(list) { await Storage.setItemAsync('queue', JSON.stringify(list)); },
};
