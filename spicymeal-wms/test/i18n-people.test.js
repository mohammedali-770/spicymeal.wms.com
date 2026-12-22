'use strict';
// Arabic for the HR, Government Relations, customers, Marketing and scheduling screens: every fixed piece of text on them has a translation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
function dictionary() {
  const ctx = vm.createContext({ localStorage: { getItem: () => 'ar' }, document: { documentElement: {}, addEventListener() {} }, window: {}, navigator: {} });
  // the part of i18n.js that looks phrases up (the rest works on the page)
  vm.runInContext(`${read('i18n.js').split('function translateNode(')[0]}\n${read('i18n-people.js').replace("'use strict';", '')}\n;globalThis.__look = look;`, ctx);
  return ctx.__look;
}

test('arabic: the fixed text of the people and customer screens is translated', () => {
  const look = dictionary();
  const missing = [];
  for (const f of ['hr.js', 'gov.js', 'customers.js', 'instagram.js', 'schedules.js']) {
    const src = read(f).replace(/<[^<>]*data-noi18n[^<>]*>[^<]*/g, '');
    for (const m of src.matchAll(/>([^<>{}$`'"=;|\n]*[A-Za-z]{3}[^<>{}$`'"=;|\n]*)</g)) {
      const t = m[1].replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      if (t && t !== 'LazyWait' && look(t) == null) missing.push(`${f}: ${t}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('arabic: messages with names, numbers and dates in them', () => {
  const look = dictionary();
  for (const s of ['Your sick leave request was approved', 'Iqama expired: TEST Person', 'Iqama expires in 14 days: TEST Person', 'Expires in 7 days: Baladiya license (TEST)', 'GR task due in 1 day: GR-0001 TEST',
    'Leave to approve: TEST Person', 'Your payslip for 2026-12 is ready', 'E101 is on approved leave on 2026-12-24', "covers E101's leave", 'Pay changed on 2026-12-15: each part of the month is paid at its own rate',
    'Only 5 days of Annual leave are available on 2026-12-24', 'Invalid date of birth', 'Choose the day to post', 'Level 2: Ready', 'You are about 300 m from your workplace. Clock in within 150 m, or ask your manager for a manual punch with the reason.']) {
    const ar = look(s);
    assert.ok(ar && /[\u0600-\u06FF]/.test(ar), s);
    assert.doesNotMatch(ar, /\b(leave|request|days|expire[sd]?|date|day|the)\b/i, `${s} → ${ar}`);
  }
});

test('help: every role that has its own screens has a help file, so the ? button never fails', () => {
  const app = read('app.js');
  const roles = [...app.slice(app.indexOf('const NAV = {'), app.indexOf('const ROUTES = {')).matchAll(/^ {2}([A-Z_]+): \[\[/gm)].map((m) => m[1]);
  assert.ok(roles.includes('EMPLOYEE') && roles.includes('HR_MANAGER'));
  for (const r of roles) assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'help', `${r}.js`)), r);
});
