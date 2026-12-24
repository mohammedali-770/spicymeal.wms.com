// Loads a screen's data and keeps the last answer on the phone. With no signal, the saved answer is shown
// and `savedAt` says from when.
import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from './api';
import { cache } from './storage';

// `fits` checks saved data still has the shape this version of the app reads; saved data that does not is not shown.
export function useCached<T>(key: string, path: string, fits?: (d: unknown) => boolean) {
  return useQuery({
    queryKey: [key],
    queryFn: async (): Promise<{ data: T; savedAt: string | null }> => {
      try {
        const data = await api<T>('GET', path);
        await cache.set(key, data);
        return { data, savedAt: null };
      } catch (e) {
        if (e instanceof ApiError && e.offline) {
          const c = await cache.get<T>(key);
          if (c && (!fits || fits(c.data))) return { data: c.data, savedAt: c.at };
        }
        throw e;
      }
    },
  });
}

export const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
