// The Applications screen must list exactly what the website's launcher lists for each person.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appChoices, appList, hiddenLink, navFor, type AppDef, type Screen } from '../src/lib/apps-core.ts';
import { hiddenRoutes, linkClosed } from '../src/lib/hidden-core.ts';
// @ts-expect-error a plain JavaScript script
import { format, readWebsite, websiteGrNav, websiteHrNav } from '../scripts/gen-apps.mjs';
import { grNav, hrNav } from '../src/lib/apps-core.ts';

const file = new URL('../src/lib/apps.json', import.meta.url);
const data = JSON.parse(readFileSync(file, 'utf8')) as { nav: Record<string, Screen[]>; apps: AppDef[]; ar: Record<string, string> };

test('apps.json is up to date with the website (run npm run gen:apps after changing its menus)', () => {
  assert.equal(readFileSync(file, 'utf8'), format(readWebsite()));
});

// every role, with and without a staff file and a team
const people = Object.keys(data.nav).flatMap((role) => [{ role }, { role, staff_id: 7, team_size: 0 }, { role, staff_id: 7, team_size: 3 }, { role, team_size: 2 }])
  .concat([{ role: 'WAREHOUSE_MANAGER', warehouse_code: 'FAC' }] as never[]);

test('the HR screens match the website for every kind of person', () => {
  const site = websiteHrNav();
  for (const me of people) assert.deepEqual(hrNav(me as never), site(me), JSON.stringify(me));
});

test('the Government Relations screens match the website for every role', () => {
  const site = websiteGrNav();
  for (const me of people.concat([{ role: 'GR_OFFICER' }] as never[])) assert.deepEqual(grNav(me as never), site(me), JSON.stringify(me));
});

test('every screen of every person sits in exactly one application; Arabic wherever the website has it', () => {
  for (const me of people) {
    const apps = appList(data.nav, data.apps, me as never);
    const listed = apps.flatMap((a) => a.screens.map((n) => n[0])).sort();
    assert.deepEqual(listed, navFor(data.nav, me as never).map((n) => n[0]).sort(), me.role);
  }
  // the long-standing applications are all in Arabic
  for (const a of appList(data.nav, data.apps, { role: 'ADMIN' } as never)) if (a.id !== 'hr' && a.id !== 'me') assert.ok(data.ar[a.name], a.name);
});

test('the role decides the applications', () => {
  const ids = (me: object) => appList(data.nav, data.apps, me as never).map((a) => a.id);
  assert.deepEqual(ids({ role: 'DRIVER' }), ['day', 'orders', 'maintenance', 'handbook']);
  assert.deepEqual(ids({ role: 'DRIVER', staff_id: 4 }), ['day', 'orders', 'maintenance', 'handbook', 'me']);
  assert.ok(ids({ role: 'HR_MANAGER' }).includes('hr'));
  assert.ok(ids({ role: 'ADMIN' }).includes('admin'));
  assert.ok(!ids({ role: 'BRANCH' }).includes('admin'));
  // the factory manager also has production; the main warehouse manager has drivers
  assert.ok(ids({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'FAC' }).includes('production'));
  assert.ok(!ids({ role: 'WAREHOUSE_MANAGER', warehouse_code: 'WH' }).includes('production'));
  assert.ok(navFor(data.nav, { role: 'WAREHOUSE_MANAGER', warehouse_code: 'WH' } as never).some((n) => n[0] === '#/drivers'));
  // the finance application keeps the website's sections
  const fin = appList(data.nav, data.apps, { role: 'ACCOUNTANT' } as never).find((a) => a.id === 'finance');
  assert.deepEqual(fin?.sections.map(([g]) => g), ['Statements', 'Bookkeeping', 'Closing']);
  // a one-screen application takes the screen's name (petty cash is head office only, so branches have no finance)
  const branch = appList(data.nav, data.apps, { role: 'BRANCH' } as never);
  assert.ok(branch.some((a) => a.id === 'inventory' && a.single && a.name === 'Stock & Waste'));
  assert.ok(!branch.some((a) => a.id === 'finance'));
});

test('an application the administrator hides leaves everyone else, and only them', () => {
  const ids = (me: object) => appList(data.nav, data.apps, me as never).map((a) => a.id);
  const hidden_apps = ['pos', 'maintenance', 'customers'];
  for (const role of ['CFO', 'ACCOUNTANT']) {
    const before = ids({ role }), after = ids({ role, hidden_apps });
    assert.ok(before.includes('pos') && !after.includes('pos'), role);
    assert.deepEqual(after.filter((x) => x !== 'more'), before.filter((x) => !hidden_apps.includes(x) && x !== 'more'), role);
  }
  assert.ok(!appList(data.nav, data.apps, { role: 'CFO', hidden_apps } as never).some((a) => a.screens.some((n) => n[0] === '#/customers')), 'a screen in no application, too');
  assert.deepEqual(ids({ role: 'ADMIN', hidden_apps }), ids({ role: 'ADMIN' }));
  const link = (role: string, href: string) => hiddenLink(data.nav, data.apps, { role, hidden_apps } as never, href);
  assert.deepEqual([link('CFO', '#/pos?tab=tills'), link('BRANCH', '#app/pos'), link('BRANCH', '#/maintenance/5'), link('CFO', '#/customers')], [true, true, true, true]);
  // a repair opened from a payment, a customer's statement, other applications, and the administrator
  assert.deepEqual([link('CFO', '#/requests/5'), link('CFO', '#/customers/7'), link('CFO', '#/dashboard'), link('ADMIN', '#/pos'), link('ADMIN', '#app/pos')], [false, false, false, false, false]);
});

test('the administrator sees who uses each application, and cannot hide My Day or Administration', () => {
  const all = new Map(appChoices(data.nav, data.apps).map((a) => [a.id, a]));
  assert.deepEqual(all.get('pos')!.roles.sort(), ['ACCOUNTANT', 'BRANCH', 'CFO']);
  assert.deepEqual([all.get('day')!.locked, all.get('admin')!.locked, all.get('pos')!.locked], [true, true, false]);
  assert.deepEqual(all.get('spicy')!.roles, []);
  assert.ok(all.get('production')!.roles.includes('WAREHOUSE_MANAGER') && all.get('customers')!.roles.includes('MARKETING'));
});

test('a hidden application closes its screens in the app, whatever leads to them', () => {
  const routes = (me: object) => hiddenRoutes(data.nav, data.apps, me as never);
  const closed = (me: object, href: string) => linkClosed(data.nav, data.apps, me as never, href);
  const staff = { staff_id: 1, team_size: 0 };
  assert.ok(routes({ role: 'BRANCH', ...staff, hidden_apps: ['me'] }).has('/home/clock'));
  const driver = { role: 'DRIVER', ...staff, hidden_apps: ['orders', 'me'] };
  assert.ok(routes(driver).has('/driver/tasks') && routes(driver).has('/driver/clock') && !routes(driver).has('/driver'));
  // "Open my overview" is an application of its own for these two
  assert.ok(closed({ role: 'MARKETING', hidden_apps: ['customers'] }, '#/home') && closed({ role: 'GR_OFFICER', hidden_apps: ['gr'] }, '#/home'));
  assert.ok(!closed({ role: 'CFO', hidden_apps: ['pos', 'gr'] }, '#/home'));
  assert.ok(routes({ role: 'BRANCH', hidden_apps: ['pos'] }).has('/pos'));
  assert.equal(routes({ role: 'ADMIN', hidden_apps: ['pos', 'me'] }).size, 0);
  // never the first screen of the app, or the way back from the message would lead to the message
  const every = data.apps.map((a) => a.id).filter((id) => !['day', 'admin'].includes(id));
  for (const role of Object.keys(data.nav)) { const off = routes({ role, ...staff, hidden_apps: every }); for (const p of role === 'EMPLOYEE' ? ['/home/clock'] : ['/driver', '/home', '/missing']) assert.ok(!off.has(p), `${role} ${p}`); }
});
