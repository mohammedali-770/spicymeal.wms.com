'use strict';
// Payments: its screens as two rows of tabs (Payments / Bank & budgets), every one in view (Ahmed, 29 Dec 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'launcher.js'), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const plain = (v) => JSON.parse(JSON.stringify(v)); // values made inside the vm are not reference-equal

test('payments application: two named rows, in the old order, nothing dropped', () => {
  const ctx = vm.createContext({ HR_SCREENS: [], GR_SCREENS: [] });
  vm.runInContext(`${cut('const APPS = [', 'const appKeys =')}\n;globalThis.APPS = APPS;`, ctx);
  const pay = ctx.APPS.find((a) => a.id === 'payments');
  assert.equal(pay.rows, true);
  assert.deepEqual(plain(pay.sections.map(([g]) => g)), ['Payments', 'Bank & budgets']);
  assert.deepEqual(plain(pay.sections.flatMap(([, l]) => l)), ['requests', 'supplier-accounts', 'opening-balances', 'payables', 'recurring', 'due-payments', 'change-requests', 'bank', 'pay-dashboard', 'pay-reports', 'cost-centers', 'budgets', 'expense-categories']);
  assert.equal(pay.screens, undefined, 'sections replace the flat list');
});

test('payments application: the rows survive the role filter and have an Arabic name', () => {
  const nav = [['#/requests', 'Requests', 'money'], ['#/bank', 'Bank', 'bank'], ['#/budgets', 'Budgets', 'chart'], ['#/home', 'Home', 'home']];
  const ctx = vm.createContext({ HR_SCREENS: [], GR_SCREENS: [], navFor: (me) => (me.role === 'CFO' ? nav : []) });
  vm.runInContext(`${cut('const APPS = [', '/** The applications of the person')}\n${cut('function appList(', 'const TONE =')}\n;globalThis.appList = appList;`, ctx);
  const pay = ctx.appList({ role: 'CFO' }).find((a) => a.id === 'payments');
  assert.equal(pay.rows, true);
  assert.deepEqual(plain(pay.sections.map(([g, l]) => [g, l.map((n) => n[1])])), [['Payments', ['Requests']], ['Bank & budgets', ['Bank', 'Budgets']]]);
  const one = ctx.appList({ role: 'X' }).find((a) => a.id === 'payments');
  assert.equal(one, undefined, 'no screens, no application');
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8');
  assert.match(i18n, /'Bank & budgets': '[\u0600-\u06FF]/);
});
