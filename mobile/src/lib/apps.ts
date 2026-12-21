// The applications and screens a person can open, exactly as the website's launcher lists them.
// The lists themselves are copied from the website into apps.json (npm run gen:apps); the rules are in apps-core.ts.
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import data from './apps.json';
import { appList as list, navFor as nav, type AppDef, type Screen, type UserLike } from './apps-core';

export type { App, Screen } from './apps-core';

const NAV = data.nav as unknown as Record<string, Screen[]>;
const APPS = data.apps as unknown as AppDef[];
export const navFor = (me: UserLike) => nav(NAV, me);
export const appList = (me: UserLike) => list(NAV, APPS, me);

// The website's picture names, as Ionicons.
type Ion = ComponentProps<typeof Ionicons>['name'];
const ICONS: Record<string, Ion> = {
  home: 'home', truck: 'bus', box: 'cube', file: 'document-text', cut: 'cut', report: 'bar-chart', money: 'cash',
  tool: 'construct', grid: 'grid', cal: 'calendar', gear: 'settings', order: 'cart', check: 'checkmark-done',
  list: 'list', inbox: 'file-tray-full', clock: 'time', tag: 'pricetag', count: 'calculator', chat: 'chatbubbles',
  users: 'people', user: 'person', car: 'car', lock: 'lock-closed', phone: 'logo-whatsapp', star: 'star',
};
export const ionFor = (name: string): Ion => ICONS[name] ?? 'apps';

// The colour of each application's jewel, from the First Taste palette (maroon, rose, plum, mustard).
const TONE: Record<string, [string, string]> = {
  day: ['#99595d', '#66393c'], orders: ['#81494c', '#4d2f31'], inventory: ['#4d2f31', '#302122'], purchasing: ['#efc565', '#d9a032'],
  production: ['#bb7f83', '#8a5357'], finance: ['#f6e0a8', '#e6b95a'], payments: ['#a86a6e', '#743f42'],
  maintenance: ['#66393c', '#3b2729'], reports: ['#f3e9e8', '#ddcfcd'], staff: ['#e6a5aa', '#c77e84'],
  admin: ['#715c5d', '#4d2f31'], hr: ['#df8c92', '#a86a6e'], me: ['#bb7f83', '#81494c'], spicy: ['#d9a032', '#a9741a'],
  more: ['#f3e9e8', '#ddcfcd'],
};
export const toneFor = (id: string): [string, string] => TONE[id] ?? TONE.day;
// light jewels carry dark pictures
export const inkFor = (id: string) => (['finance', 'reports', 'more', 'purchasing'].includes(id) ? '#4d2f31' : '#fff');

// The website's own Arabic for these names (copied into apps.json with the lists).
const AR = data.ar as Record<string, string>;
// Arabic for the app's own tiles, which the website does not have.
const APP_AR: Record<string, string> = { 'POS till': 'نقطة البيع', 'Sell at the counter on this iPad': 'البيع عند الكاشير من هذا الآيباد' };
export const trApp = (lang: 'en' | 'ar', s: string, n?: number) => {
  const w = lang === 'ar' ? (AR[s] ?? APP_AR[s] ?? s) : s;
  return n === undefined ? w : w.replace('{n}', String(n));
};
