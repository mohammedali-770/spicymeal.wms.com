// The Applications screen must list exactly what the website's launcher lists for each person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appList, navFor, type AppDef, type Screen } from '../src/lib/apps-core.ts';
// @ts-expect-error a plain JavaScript script
import { format, readWebsite } from '../scripts/gen-apps.mjs';

const file = new URL('../src/lib/apps.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8')) as { nav: Record<string, Screen[]>; apps: AppDef[]; ar: Record<string, string> };

test('apps.json is up to date with the website (run npm run gen:apps after changing its menus)', () => {
  assert.equal(readFileSync(file, 'utf8'), format(readWebsite()));
});

test('every screen of every role sits in exactly one application, and every name has Arabic', () => {
  const people = [...Object.keys(data.nav).map((role) => ({ role })), { role: 'WAREHOUSE_MANAGER', warehouse_code: 'FAC' }];
  for (const me of people) {
    const apps = appList(data.nav, data.apps, me as never);
    const listed = apps.flatMap((a) => a.screens.map((n) => n[0])).sort();
    assert.deepEqual(listed, navFor(data.nav, me as never).map((n) => n[0]).sort(), me.role);
    for (const a of apps) for (const w of [a.name, a.desc, ...a.screens.map((n) => n[1])]) if (w) assert.ok(data.ar[w], `Arabic for "${w}"`);
  }
});

test('the role decides the applications', () => {
  const ids = (me: object) => appList(data.nav, data.apps, me as never).map((a) => a.id);
  assert.deepEqual(ids({ role: 'DRIVER' }), ['day', 'orders', 'maintenance']);
  assert.ok(ids({ role: 'ADMIN' }).includes('admin'));
  assert.ok(!ids({ role: 'BRANCH' }).includes('admin'));
  // the factory manager also has production; the main warehouse manager has drivers
  assert.ok(ids({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'FAC' }).includes('production'));
  assert.ok(!ids({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'WH' }).includes('production'));
  assert.ok(navFor(data.nav, { role: 'WAREHOUSE_MANAGER', warehouse_code: 'WH' } as never).some((n) => n[0] === '#/drivers'));
  // the finance application keeps the website's sections
  const fin = appList(data.nav, data.apps, { role: 'ACCOUNTANT' } as never).find((a) => a.id === 'finance');
  assert.deepEqual(fin?.sections.map(([g]) => g), ['Statements', 'Bookkeeping', 'Closing']);
  // a one-screen application takes the screen's name
  const branch = appList(data.nav, data.apps, { role: 'BRANCH' } as never);
  assert.ok(branch.some((a) => a.id === 'finance' && a.single && a.name === 'Petty Cash'));
});
