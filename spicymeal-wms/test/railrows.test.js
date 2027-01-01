'use strict';
// Long applications (Finance, Payments): their sections as pages switched by buttons at the start of the one row of tabs,
// no drop-down (Ahmed, 29 Dec 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'launcher.js'), 'utf8');
const cut = (from, to) => src.slice(src.indexOf(from), src.indexOf(to));
const plain = (v) => JSON.parse(JSON.stringify(v)); // values made inside the vm are not reference-equal

test('payments application: two named pages, in the old order, nothing dropped', () => {
  const ctx = vm.createContext({ HR_SCREENS: [], GR_SCREENS: [] });
  vm.runInContext(`${cut('const APPS = [', 'const appKeys =')}\n;globalThis.APPS = APPS;`, ctx);
  const pay = ctx.APPS.find((a) => a.id === 'payments');
  assert.deepEqual(plain(pay.sections.map(([g]) => g)), ['Payments', 'Bank & budgets']);
  assert.deepEqual(plain(ctx.APPS.find((a) => a.id === 'finance').sections.map(([g]) => g)), ['Statements', 'Bookkeeping', 'Closing']);
  assert.deepEqual(plain(pay.sections.flatMap(([, l]) => l)), ['requests', 'staff-claims', 'supplier-accounts', 'opening-balances', 'payables', 'recurring', 'due-payments', 'change-requests', 'bank', 'pay-dashboard', 'pay-reports', 'cost-centers', 'budgets', 'expense-categories']);
  assert.equal(pay.screens, undefined, 'sections replace the flat list');
});

test('payments application: the pages survive the role filter and have an Arabic name', () => {
  const nav = [['#/requests', 'Requests', 'money'], ['#/bank', 'Bank', 'bank'], ['#/budgets', 'Budgets', 'chart'], ['#/home', 'Home', 'home']];
  const ctx = vm.createContext({ HR_SCREENS: [], GR_SCREENS: [], navFor: (me) => (me.role === 'CFO' ? nav : []) });
  vm.runInContext(`${cut('const APPS = [', '/** The applications of the person')}\n${cut('function appList(', 'const TONE =')}\n;globalThis.appList = appList;`, ctx);
  const pay = ctx.appList({ role: 'CFO' }).find((a) => a.id === 'payments');
  assert.deepEqual(plain(pay.sections.map(([g, l]) => [g, l.map((n) => n[1])])), [['Payments', ['Requests']], ['Bank & budgets', ['Bank', 'Budgets']]]);
  const one = ctx.appList({ role: 'X' }).find((a) => a.id === 'payments');
  assert.equal(one, undefined, 'no screens, no application');
  const i18n = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n.js'), 'utf8');
  assert.match(i18n, /'Bank & budgets': '[\u0600-\u06FF]/);
});

test('the row of tabs: the page buttons, the open page lit, the other one opening its first screen', () => {
  // shellRail rendered against a tiny DOM: only what it touches
  const html = { v: '' };
  const rail = { dataset: {}, hidden: false, classList: { toggle() {} }, set innerHTML(v) { html.v = v; }, get innerHTML() { return html.v; } };
  const ctx = vm.createContext({
    $: (q) => (q === '#nav' ? rail : q === '#more-btn' ? { set onclick(f) {} } : null), $$: () => [], esc: (s) => String(s), icon: () => '', navCount: () => '',
    deck: {}, popMenu() {}, railFit: Object.assign(() => {}, {}), railInk() {}, matchMedia: () => ({ matches: false }), window: {}, addEventListener() {}, document: {}, cm: {},
  });
  vm.runInContext(`${cut('function shellRail(', '/** Tabs that do not fit')}\n;globalThis.shellRail = shellRail;`, ctx);
  const app = { sections: [['Payments', [['#/requests', 'Requests'], ['#/payables', 'Payables']]], ['Bank & budgets', [['#/bank', 'Bank'], ['#/budgets', 'Budgets']]]], screens: [['#/requests', 'Requests'], ['#/payables', 'Payables'], ['#/bank', 'Bank'], ['#/budgets', 'Budgets']] };
  ctx.shellRail(app, ['#/budgets', 'Budgets'], (h) => h === '#/budgets');
  assert.match(html.v, /<a class="rail-pg" href="#\/requests">Payments<\/a>/, 'the other page opens its first screen');
  assert.match(html.v, /<a class="rail-pg on" href="#\/budgets" aria-current="true">Bank &amp; budgets|<a class="rail-pg on" href="#\/budgets" aria-current="true">Bank & budgets/, 'the open page is lit and keeps the screen');
  assert.doesNotMatch(html.v, /Requests<\/span>/, 'only the open page\u2019s tabs are in the row');
  assert.match(html.v, /Bank<\/span>.*Budgets<\/span>/, 'the open page\u2019s tabs');
  assert.doesNotMatch(html.v, /sec-btn|rail-sec/, 'no section menu beside the pages');
  html.v = '';
  ctx.shellRail({ sections: [[null, [['#/a', 'A'], ['#/b', 'B']]]], screens: [['#/a', 'A'], ['#/b', 'B']] }, ['#/a', 'A'], (h) => h === '#/a');
  assert.doesNotMatch(html.v, /rail-pages/, 'an application without sections has no page buttons');
});
