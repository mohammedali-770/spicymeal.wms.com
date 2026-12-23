// Sales Intelligence: what every tab gets from the screen, and how a tab reads its figures.
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '@/lib/api';
import type { SiFilter, SiMeta, SiPeriod } from '@/lib/si-core';

export interface SiTabProps {
  f: SiFilter; meta: SiMeta; params: Record<string, string>;
  /** Change the link: filters, tab, focus or item. */
  go: (patch: Record<string, string>) => void;
  /** The period the tab's answer used (for the period line and file names). */
  onPeriod: (p: SiPeriod | null) => void;
}

/** One tab's figures from /api/si/<path>, kept on screen while new filters load. */
export function useSi<D extends { period?: SiPeriod }>(path: string, qs: string, onPeriod: (p: SiPeriod | null) => void) {
  const q = useQuery({ queryKey: ['si', path, qs], queryFn: () => api<D>('GET', `/api/si/${path}?${qs}`), placeholderData: (prev) => prev });
  const p = q.data?.period ?? null;
  useEffect(() => { onPeriod(p); }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  return q;
}
