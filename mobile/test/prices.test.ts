import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appProblem, comparedPlaces, emptyText, freeTillItems, prcBadge, prcGap, prcTitle, priceCheckRoute, pricesShown, seenCell, shouldBe, toLookAt, type PrcCell, type PriceCheck, type PrcRow } from '../src/lib/prices-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import { hasArabic } from '../src/lib/i18n.ts';

const note = { id: 9, reason: 'On offer', by_name: 'Sara', at: '2026-12-24T10:00:00.000Z' };
const cell = (o: Partial<PrcCell>): PrcCell => ({ state: 'SAME', price_h: 1500, expected_h: 1500, key: 'k', ...o });
const row = (id: string, name_en: string, app: PrcCell, jahez: PrcCell): PrcRow => ({ id, name_en, name_ar: 'صنف', category_en: 'Meals', category_ar: 'الوجبات', size: id === 'c' ? 'Large' : null, price_h: 1500, cells: { APP: app, 1: jahez } });
const place = (key: string, state: 'OK' | 'NO_LIST', name_en: string) => ({ key, name_en, name_ar: 'تطبيق', markup_bp: 0, state, error: null, counts: { same: 1, diff: 1, missing: 2, extra: 3, on_purpose: 0 } });
const v: PriceCheck = { till: { items: 3, seen_at: null, no_price: 0 }, places: [place('APP', 'OK', 'Spicy Meal App'), place('1', 'OK', 'Jahez'), place('2', 'NO_LIST', 'Keeta')],
  rows: [row('a', 'Hummus', cell({}), cell({})), row('b', 'Wrap', cell({ state: 'DIFF', price_h: 1400 }), cell({})), row('c', 'Burger', cell({ state: 'DIFF', price_h: 1300, note }), cell({ state: 'MISSING', price_h: null, key: undefined }))],
  extras: [{ place: '1', key: 'x', name_en: 'Dip', name_ar: null, size_en: null, size_ar: null, price_h: 300, suggest: 'a' }, { place: '1', key: 'y', name_en: 'Offer', name_ar: null, size_en: null, size_ar: null, price_h: 900, suggest: null, note }] };

test('the price check opens natively for the administrator and marketing', () => {
  assert.deepEqual(nativeRoute('#/price-check', 'MARKETING'), { pathname: '/prices' });
  assert.deepEqual(priceCheckRoute('#/price-check?tab=places', 'ADMIN'), { pathname: '/prices' });
  assert.equal(priceCheckRoute('#/price-check', 'BRANCH'), null);
  assert.equal(priceCheckRoute('#/price-check/list/3', 'ADMIN'), null); // price files are uploaded on the website
});

test('what to look at, what is on purpose and everything, for every app or one', () => {
  const ids = (f: Parameters<typeof pricesShown>[1]) => { const s = pricesShown(v, f); return [s.rows.map((r) => r.id).join(''), s.extras.map((x) => x.key).join('')]; };
  assert.deepEqual(ids({ q: '', place: '', show: 'look' }), ['bc', 'x']);
  assert.deepEqual(ids({ q: '', place: 'APP', show: 'look' }), ['b', '']);
  assert.deepEqual(ids({ q: '', place: '1', show: 'look' }), ['c', 'x']);
  assert.deepEqual(ids({ q: '', place: '', show: 'purpose' }), ['c', 'y']);
  assert.deepEqual(ids({ q: ' hum', place: '', show: 'all' }), ['a', '']);
  assert.equal(comparedPlaces(v).length, 2);
  assert.equal(toLookAt(v.places[0]), 6);
  assert.deepEqual(freeTillItems(v, v.extras[0]).map((r) => r.id), ['a', 'c']);
});

test('delivery apps without a price yet, and what an empty list says', () => {
  const none: PriceCheck = { ...v, places: [{ ...v.places[0], state: 'NOT_READ', error: 'The Spicy Meal App refused the request (503)' }, { ...v.places[2], markup_bp: 1500 }], rows: v.rows.map((r) => ({ ...r, cells: {} })), extras: [] };
  assert.equal(pricesShown(none, { q: '', place: '', show: 'look' }).rows.length, 3); // every item, to type the first prices
  assert.equal(shouldBe(none.rows[0], none.places[1]), 1725);
  assert.equal(appProblem(none.places[0], (s, x) => s.replace('{code}', x?.code ?? '')), 'The Spicy Meal App refused the request (503)');
  assert.deepEqual(seenCell(v.rows[1], 'APP'), { place: 'APP', id: 'b', till_h: 1500, price_h: 1400 });
  const says = [emptyText({ ...v, rows: [] }, { q: '', show: 'look' }, false), emptyText({ ...v, places: [] }, { q: '', show: 'look' }, false), emptyText(v, { q: 'x', show: 'all' }, false), ...[true, false].flatMap((below) => [emptyText(v, { q: 'x', show: 'look' }, below), emptyText(v, { q: '', show: 'purpose' }, below), emptyText(v, { q: '', show: 'look' }, below)])];
  assert.equal(new Set(says).size, 9);
  for (const w of [...says, 'The Spicy Meal App refused the request ({code})']) assert.ok(hasArabic(w), w);
});

test('badges, signs and names', () => {
  assert.deepEqual(prcBadge(v.rows[1].cells.APP), ['Different price', 'bad']);
  assert.deepEqual(prcBadge(v.rows[2].cells.APP), ['On purpose', 'plain']);
  assert.deepEqual(prcBadge(cell({ state: 'MISSING', hidden: true })), ['Hidden there', 'warn']);
  assert.equal(prcGap(v.rows[1].cells.APP), '−1.00');
  assert.equal(prcGap(cell({ price_h: 1630 })), '+1.30');
  assert.equal(prcTitle(v.rows[2], 'en'), 'Burger · Large');
  for (const w of ['Price Check', 'Different price', 'Not sold there', 'Hidden there', 'On purpose', 'Every item']) assert.ok(hasArabic(w), w);
});
