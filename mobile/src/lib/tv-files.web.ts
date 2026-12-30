// Web version of tv-files.ts (the browser preview): the files are held in memory for as long as the page is open.
import { API_URL } from './api';
import { TvError, type TvFiles } from './tv-core';
import type { TvUpdateDeps } from './tv-update';

const held = new Map<string, string>();

export const tvFiles: TvFiles = {
  async have(m) { return held.get(m.key) ?? null; },
  async fetch(m, urls, token) {
    const parts: Blob[] = [];
    for (const url of urls) {
      const own = url.startsWith('/');
      const res = await fetch(own ? API_URL + url : url, { headers: own ? { Authorization: `Bearer ${token}` } : undefined }).catch(() => null);
      if (!res || !res.ok) throw new TvError(res ? res.status : 0, 'The file could not be downloaded');
      parts.push(await res.blob());
    }
    const uri = URL.createObjectURL(new Blob(parts, { type: m.mime }));
    held.set(m.key, uri);
    return uri;
  },
  async drop(m) { const u = held.get(m.key); if (u) URL.revokeObjectURL(u); held.delete(m.key); },
  async tidy(keep) {
    const keys = new Set(keep.map((m) => m.key));
    for (const [k, u] of held) if (!keys.has(k)) { URL.revokeObjectURL(u); held.delete(k); }
  },
};
/** A browser has no app to update. */
export const tvAppFiles: TvUpdateDeps['files'] = {
  async have() { return null; },
  async fetch() { throw new Error('Not on the web'); },
  async clear() { /* nothing is kept */ },
};
