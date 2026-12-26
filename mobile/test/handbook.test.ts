import assert from 'node:assert/strict';
import test from 'node:test';
import { askHandbook, handbookRoute, hbBlocks, hbChanged, hbComplete, hbDay, hbForm, hbText, hbTitle, type HbPage } from '../src/lib/handbook-core.ts';
import { clearAllAsk } from '../src/lib/ai-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';

const words = { title_en: 'Washing hands', title_ar: 'غسل اليدين', body_en: 'Use soap.', body_ar: 'استخدم الصابون.' };
const page = (over: Partial<HbPage>): HbPage => ({ id: 3, topic: 'FOOD', archived: false, can_write: true, can_publish: false, live: { ...words, version: 1, published_at: '2026-12-24T22:10:00.000Z' }, ...over });

test('the handbook opens natively for every person who signs in', () => {
  for (const role of ['ADMIN', 'CFO', 'HR_MANAGER', 'BRANCH', 'DRIVER', 'EMPLOYEE', 'TECHNICIAN']) {
    assert.deepEqual(nativeRoute('#/handbook', role), { pathname: '/handbook', params: {} });
    assert.deepEqual(nativeRoute('#/handbook/3?lang=ar', role), { pathname: '/handbook/[id]', params: { id: '3', lang: 'ar' } });
    assert.deepEqual(nativeRoute('#/handbook/ask', role), { pathname: '/handbook/ask', params: {} });
  }
  assert.deepEqual(handbookRoute('#/handbook?q=soap'), { pathname: '/handbook', params: { q: 'soap' } });
  assert.deepEqual(handbookRoute('#/handbook/new'), { pathname: '/handbook/edit', params: {} });
  assert.deepEqual(handbookRoute('#/handbook/edit/3?from=9'), { pathname: '/handbook/edit', params: { id: '3', from: '9' } });
  assert.deepEqual(handbookRoute('#/handbook/edit/3?from=x'), { pathname: '/handbook/edit', params: { id: '3' } });
  assert.equal(handbookRoute('#/handbook/x'), null);
  assert.equal(handbookRoute('#/help'), null);
});

test('a page reads in the chosen language, or in the only one a draft has', () => {
  assert.equal(hbTitle(words, 'ar'), 'غسل اليدين');
  assert.equal(hbTitle({ title_en: 'Fire', title_ar: '' }, 'ar'), 'Fire');
  assert.equal(hbText({ body_en: '', body_ar: 'نص' }, 'en'), 'نص');
  assert.equal(hbDay('2026-12-24T22:10:00.000Z'), '25/12/2026'); // the day in Riyadh
});

test('headings, points, steps and paragraphs are read as on the website', () => {
  assert.deepEqual(hbBlocks('First line\nsecond line\n\n# When\n- before\n* after\n\n1. Wet\n1. Soap\n3) Dry\nDone'), [
    { kind: 'text', text: 'First line\nsecond line' }, { kind: 'heading', text: 'When' }, { kind: 'point', text: 'before' }, { kind: 'point', text: 'after' },
    { kind: 'step', n: 1, text: 'Wet' }, { kind: 'step', n: 2, text: 'Soap' }, { kind: 'step', n: 3, text: 'Dry' }, { kind: 'text', text: 'Done' }]);
  assert.deepEqual(hbBlocks('٢. بلّل'), [{ kind: 'step', n: 2, text: 'بلّل' }]);
  assert.deepEqual(hbBlocks('20 seconds\n-5 degrees'), [{ kind: 'text', text: '20 seconds\n-5 degrees' }]); // a number or a minus alone starts no list
  assert.deepEqual(hbBlocks(null), []);
});

test('the form starts with the draft, else the earlier text, else the published page', () => {
  assert.deepEqual(hbForm(null), { topic: 'WORK', note: '', title_en: '', title_ar: '', body_en: '', body_ar: '' });
  const old = { id: 9, version: 1, ...words, body_en: 'Old.' };
  assert.equal(hbForm(page({})).body_en, 'Use soap.');
  assert.equal(hbForm(page({}), old).body_en, 'Old.');
  const f = hbForm(page({ working: { ...words, topic: 'CASH', can_drop: true, body_en: 'Draft.', body_ar: '', status: 'DRAFT', note: 'why', return_reason: null, stamp: 2 } }), old);
  assert.deepEqual([f.body_en, f.body_ar, f.note, f.topic], ['Draft.', '', 'why', 'CASH']);
  assert.equal(hbComplete(f), false);
  assert.equal(hbComplete({ ...f, body_ar: 'نص' }), true);
  assert.equal(hbChanged(f, { ...f }), false);
  assert.equal(hbChanged(f, { ...f, note: 'x' }), true);
});

test('signing out empties the handbook conversation', () => {
  askHandbook.store(askHandbook.gen(), [{ role: 'user', text: 'Leave?' }, { role: 'assistant', text: 'Ask HR.', pages: [{ id: 3, title_en: 'Leave', title_ar: 'الإجازات' }] }]);
  assert.equal(askHandbook.turns()[1].pages?.[0].id, 3);
  clearAllAsk();
  assert.deepEqual(askHandbook.turns(), []);
});
