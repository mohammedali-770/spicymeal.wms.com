import type { Lang } from './i18n';

// Dates as the website writes them: 19/12/2026 (day/month/year, Gregorian, Latin digits) in both languages.
export function fmtDate(ymd: string, _lang?: Lang): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : ymd;
}

// 19/12/2026, 20:22 in the phone's own time, like the website's fmtTime.
export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}
