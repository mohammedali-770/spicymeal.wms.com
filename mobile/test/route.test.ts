import assert from 'node:assert/strict';
import test from 'node:test';
import { appList, navFor } from '../src/lib/apps-core.ts';
import { nativeRoute } from '../src/lib/route-core.ts';
import data from '../src/lib/apps.json' with { type: 'json' };

const NAV = data.nav as unknown as Parameters<typeof navFor>[0];
const APPS = data.apps as unknown as Parameters<typeof appList>[1];

test('every screen of every role opens natively (no website view is left)', () => {
  const missing: string[] = [];
  for (const role of Object.keys(NAV)) for (const warehouse_code of [null, 'FAC']) for (const staff_id of [null, 1]) for (const team_size of [0, 3]) {
    const me = { role, warehouse_code, staff_id, team_size } as Parameters<typeof navFor>[1];
    const hrefs = new Set(navFor(NAV, me).map((s) => s[0]));
    for (const a of appList(NAV, APPS, me)) for (const s of a.screens) hrefs.add(s[0]);
    for (const h of hrefs) if (!nativeRoute(h, role)) missing.push(`${role} ${h}`);
  }
  assert.deepEqual([...new Set(missing)], []);
});

test("the server's notification links open a screen for the person they go to", () => {
  const cases: [string, string, string][] = [
    ['#/hr/settlements', 'CFO', '/hr/eosb'], ['#/hr/team', 'BRANCH', '/hr/board'], ['#/me', 'EMPLOYEE', '/home/clock'], ['#/panel', 'GR_OFFICER', '/gr'],
    ['#/inbox/12', 'ACCOUNTANT', '/inbox/[id]'], ['#/calendar?day=2026-12-01&open=7', 'BRANCH', '/calendar/[id]'], ['#/calendar?day=2026-12-01', 'CFO', '/calendar'],
    ['#/gr/tasks/4', 'GR_OFFICER', '/gr/task/[id]'], ['#/quotes/3', 'WAREHOUSE_MANAGER', '/quotes/[id]'], ['#/po/9', 'CFO', '/buy/po/[id]'],
  ];
  for (const [href, role, want] of cases) assert.equal(nativeRoute(href, role)?.pathname, want, `${href} for ${role}`);
  assert.equal(nativeRoute('#/calendar?open=7', 'CFO')?.params?.id, '7');
  // a day with no event (a cancelled one) opens that day, not today
  assert.deepEqual(nativeRoute('#/calendar?day=2027-01-14', 'BRANCH'), { pathname: '/calendar', params: { day: '2027-01-14' } });
  assert.equal(nativeRoute('#/no-such-screen', 'ADMIN'), null);
});
