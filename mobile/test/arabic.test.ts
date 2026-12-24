import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';
import { hasArabic, translate } from '../src/lib/i18n.ts';

const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

test('the word after a number agrees with it in Arabic', () => {
  const days = (n: number) => translate('ar', 'lasts {n} days', { n });
  assert.deepEqual([1, 2, 5, 25, 100].map(days), ['يكفي يوم واحد', 'يكفي يومين', 'يكفي 5 أيام', 'يكفي 25 يومًا', 'يكفي 100 يوم']);
  assert.equal(translate('ar', '{n} open job(s)', { n: 2 }), 'أمرا عمل مفتوحان');
  assert.equal(translate('en', 'lasts {n} days', { n: 2 }), 'lasts 2 days');
});

test('a word with two meanings shows the right Arabic, and plain English', () => {
  assert.equal(translate('ar', 'Day'), 'اليوم');
  assert.equal(translate('ar', 'Day##shift'), 'نهاري');
  assert.equal(translate('en', 'Day##shift'), 'Day');
  assert.notEqual(translate('ar', 'Void##bank line'), translate('ar', 'Cancel'));
  assert.notEqual(translate('ar', 'Void'), translate('ar', 'Cancel##go back'));
});

test('the website and the phone app count the same way', () => {
  const table = (s: string) => s.match(/const COUNTED[^=]*= (\{[\s\S]*?\n\});?/)![1];
  assert.equal(table(src('../src/lib/ar-count.ts')), table(src('../../spicymeal-wms/public/i18n.js')));
});

test('a phrase on the phone that the website has in Arabic is in Arabic on the phone too', () => {
  const web = (f: string) => src(`../../spicymeal-wms/public/${f}`);
  const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
  vm.runInContext(`${web('i18n.js').split('function translateNode(')[0]}\n${web('i18n-people.js').replace("'use strict';", '')}\n;globalThis.__AR = AR;`, ctx);
  const AR = (ctx as { __AR: Record<string, string> }).__AR;
  const missing = new Set<string>();
  for (const f of readdirSync(new URL('../src', import.meta.url), { recursive: true }) as string[]) {
    if (!/\.tsx?$/.test(f) || /i18n\.ts$|theme\.ts$/.test(f)) continue;
    for (const m of src(`../src/${encodeURI(f)}`).matchAll(/'((?:\\.|[^'\\\n])*)'/g)) {
      const k = m[1].replace(/\\'/g, "'");
      if (/[A-Za-z]{3}/.test(k) && /[A-Z]| /.test(k) && Object.hasOwn(AR, k) && !hasArabic(k)) missing.add(`${f}: ${k}`);
    }
  }
  assert.deepEqual([...missing], []);
});
