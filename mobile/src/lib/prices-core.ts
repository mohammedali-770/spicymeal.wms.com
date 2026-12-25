// Price check in the app (the website's #/price-check, administrator and marketing): the till's prices beside the Spicy Meal
// App's and the delivery apps', and what differs. The delivery apps and their price files are set up on the website.
// No value imports, so the tests run in node.
import type { NativeRoute } from './orders-core';

export type PrcState = 'SAME' | 'DIFF' | 'MISSING';
export type PrcShow = 'look' | 'purpose' | 'all';
export type PrcTone = 'ok' | 'bad' | 'warn' | 'plain';
export interface PrcNote { id: number; reason: string; by_name: string | null; at: string }
export interface PrcCell { state: PrcState; price_h: number | null; expected_h: number; hidden?: boolean; typed?: boolean; key?: string; name_en?: string | null; name_ar?: string | null; size_en?: string | null; size_ar?: string | null; note?: PrcNote | null }
export interface PrcPlace { key: string; id?: number; name_en: string; name_ar: string; markup_bp: number; state: 'OK' | 'NOT_CONNECTED' | 'NOT_READ' | 'NO_LIST' | 'OFF'; error: string | null; list_at?: string | null;
  counts: { same: number; diff: number; missing: number; extra: number; on_purpose: number } }
export interface PrcRow { id: string; name_en: string | null; name_ar: string | null; category_en: string | null; category_ar: string | null; size: string | null; price_h: number; cells: Record<string, PrcCell> }
export interface PrcExtra { place: string; key: string; name_en: string | null; name_ar: string | null; size_en: string | null; size_ar: string | null; price_h: number; suggest: string | null; note?: PrcNote | null }
export interface PriceCheck { till: { items: number; seen_at: string | null; no_price: number }; places: PrcPlace[]; rows: PrcRow[]; extras: PrcExtra[] }

export const PRC_ROLES = ['ADMIN', 'MARKETING'];
export const PRC_SHOW: [PrcShow, string][] = [['look', 'To look at'], ['purpose', 'On purpose'], ['all', 'Every item']];
export const PRC_STATE: Record<PrcState, [string, PrcTone]> = { DIFF: ['Different price', 'bad'], MISSING: ['Not sold there', 'warn'], SAME: ['Same price', 'ok'] };

export function priceCheckRoute(href: string, role: string | undefined): NativeRoute | null {
  return href.split('?')[0] === '#/price-check' && PRC_ROLES.includes(role ?? '') ? { pathname: '/prices' } : null;
}

type Named = { name_en?: string | null; name_ar?: string | null };
type Sized = { size?: string | null; size_en?: string | null; size_ar?: string | null };
export const prcName = (o: Named, lang: string) => (lang === 'ar' && o.name_ar) || o.name_en || o.name_ar || '';
export const prcSize = (o: Sized, lang: string) => (lang === 'ar' && o.size_ar) || o.size_en || o.size || '';
export const prcTitle = (o: Named & Sized, lang: string) => [prcName(o, lang), prcSize(o, lang)].filter(Boolean).join(' · ');
/** What the badge beside a price says. */
export const prcBadge = (c: PrcCell): [string, PrcTone] => (c.note ? ['On purpose', 'plain'] : c.hidden ? ['Hidden there', 'warn'] : PRC_STATE[c.state]);
/** A difference with its sign, as the website writes it: +1.30 or −1.00. */
export const prcGap = (c: PrcCell) => { const g = (c.price_h ?? 0) - c.expected_h; return `${g > 0 ? '+' : '−'}${(Math.abs(g) / 100).toFixed(2)}`; };
/** The places whose prices could be compared, or only the chosen one. */
export const comparedPlaces = (v: PriceCheck, place = '') => v.places.filter((p) => p.state === 'OK' && (!place || p.key === place));
export const toLookAt = (p: PrcPlace) => p.counts.diff + p.counts.missing + p.counts.extra;

/** Delivery apps that have no price yet: the first one can be typed on an item. */
export const emptyPlaces = (v: PriceCheck) => v.places.filter((p) => p.state === 'NO_LIST');
/** What an item should cost in a place: the till's price with the place's markup (as the server counts it). */
export const shouldBe = (r: PrcRow, p: PrcPlace) => Math.round((r.price_h * (10000 + p.markup_bp)) / 10000);
/** A mark goes with the prices on the screen, so the server refuses what changed since. */
export const seenCell = (r: PrcRow, place: string) => ({ place, id: r.id, till_h: r.price_h, price_h: r.cells[place].price_h });
/** Why the app's prices are not there, with the app's answer number kept out of the phrase that is translated. */
export function appProblem(p: PrcPlace, t: (s: string, v?: Record<string, string>) => string): string {
  if (p.state === 'NOT_CONNECTED') return t('The app is not connected to the ERP yet.');
  const m = /^The Spicy Meal App refused the request \((\d+)\)$/.exec(p.error ?? '');
  return m ? t('The Spicy Meal App refused the request ({code})', { code: m[1] }) : t(p.error ?? '');
}
/** What the list says when it has no till item to show. `below`: lines sold only there are shown under it. */
export function emptyText(v: PriceCheck, f: { q: string; show: PrcShow }, below: boolean): string {
  if (!v.rows.length) return 'No menu items yet. They arrive with the till’s menu.';
  if (!comparedPlaces(v).length && !emptyPlaces(v).length) return 'There is nothing to compare the till with yet. Add a delivery app and its prices on the website.';
  if (f.q.trim() || f.show === 'all') return below ? 'No till item found. The items below are sold only there.' : f.show === 'all' || !comparedPlaces(v).length ? 'No menu items found.' : 'Nothing in this list matches. Choose “Every item” to look through all of them.';
  if (f.show === 'purpose') return below ? 'No till item is marked as on purpose. The items below are sold only there.' : 'Nothing is marked as on purpose.';
  return below ? 'Every till item is as it should be. The items below were not found on the till.' : 'Nothing to look at. Every price is as it should be.';
}

/** The rows and the "not on the till" lines the screen shows for what was typed and chosen. */
export function pricesShown(v: PriceCheck, f: { q: string; place: string; show: PrcShow }): { rows: PrcRow[]; extras: PrcExtra[] } {
  const w = f.q.trim().toLowerCase(), keys = comparedPlaces(v, f.place).map((p) => p.key);
  const all = f.show === 'all' || (!comparedPlaces(v).length && emptyPlaces(v).length > 0); // nothing to compare yet: every item, to type the first prices
  const has = (...x: (string | null)[]) => !w || x.filter(Boolean).join(' ').toLowerCase().includes(w);
  const want = (open: boolean, note: boolean) => all || (f.show === 'purpose' ? note : open);
  return {
    rows: v.rows.filter((r) => has(r.name_en, r.name_ar, r.size) && want(keys.some((k) => r.cells[k].state !== 'SAME' && !r.cells[k].note), keys.some((k) => !!r.cells[k].note))),
    extras: v.extras.filter((x) => (!f.place || x.place === f.place) && has(x.name_en, x.name_ar, x.size_en, x.size_ar) && want(!x.note, !!x.note)),
  };
}
/** The till items a line that was not found may still be: those with no price at that place yet, and the one suggested. */
export const freeTillItems = (v: PriceCheck, x: PrcExtra) => v.rows.filter((r) => !r.cells[x.place]?.key || r.cells[x.place].hidden || r.id === x.suggest);
