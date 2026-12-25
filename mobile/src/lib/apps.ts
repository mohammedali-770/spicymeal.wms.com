// The applications and screens a person can open, exactly as the website's launcher lists them.
// The lists themselves are copied from the website into apps.json (npm run gen:apps); the rules are in apps-core.ts.
import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import data from './apps.json';
import { appChoices as choices, appList as list, navFor as nav, type AppDef, type Screen, type UserLike } from './apps-core';
import { hiddenRoutes, linkClosed } from './hidden-core';

export type { App, Screen } from './apps-core';

const NAV = data.nav as unknown as Record<string, Screen[]>;
const APPS = data.apps as unknown as AppDef[];
export const navFor = (me: UserLike) => nav(NAV, me);
export const appList = (me: UserLike) => list(NAV, APPS, me);
export const appChoices = () => choices(NAV, APPS);
export const isHidden = (me: UserLike | null | undefined, href: string) => !!me && linkClosed(NAV, APPS, me, href);
export const screenHidden = (me: UserLike | null | undefined, path: string) => !!me && hiddenRoutes(NAV, APPS, me).has(path);

// Links are opened from many places that know only the role, so the person signed in is kept here (session.tsx sets it).
let person: UserLike | null = null;
export const setAppsUser = (me: UserLike | null) => { person = me; };
export const linkHidden = (href: string) => isHidden(person, href);

// The website's picture names, as Ionicons.
type Ion = ComponentProps<typeof Ionicons>['name'];
const ICONS: Record<string, Ion> = {
  home: 'home', truck: 'bus', box: 'cube', file: 'document-text', cut: 'cut', report: 'bar-chart', money: 'cash',
  tool: 'construct', grid: 'grid', cal: 'calendar', gear: 'settings', order: 'cart', check: 'checkmark-done',
  list: 'list', inbox: 'file-tray-full', clock: 'time', tag: 'pricetag', count: 'calculator', chat: 'chatbubbles',
  users: 'people', user: 'person', car: 'car', lock: 'lock-closed', phone: 'logo-whatsapp', star: 'star', tv: 'tv',
};
export const ionFor = (name: string): Ion => ICONS[name] ?? 'apps';

// The tone of each application on the website (TONE in launcher.js), as the colour of its jewel.
const TONE: Record<string, [string, string]> = {
  day: ['#B3122E', '#6E0A1B'], orders: ['#7A1430', '#3E0815'], inventory: ['#2A2622', '#0E0C0B'], purchasing: ['#C9A24A', '#8A6A22'],
  production: ['#9A6A3A', '#5A3A1A'], finance: ['#D8C08A', '#A68A4E'], payments: ['#C2183A', '#7A0B22'],
  maintenance: ['#4A4E55', '#22252A'], reports: ['#E9E2D4', '#C9BFA9'], staff: ['#D9C7A6', '#A9946E'], checklists: ['#D9C7A6', '#A9946E'], handbook: ['#D8C08A', '#A68A4E'],
  admin: ['#5C6B7A', '#2F3A46'], hr: ['#9A6A3A', '#5A3A1A'], me: ['#E9E2D4', '#C9BFA9'], spicy: ['#7A1430', '#3E0815'],
  pos: ['#7A1430', '#3E0815'], more: ['#E9E2D4', '#C9BFA9'], complaints: ['#C2183A', '#7A0B22'],
};
export const toneFor = (id: string): [string, string] => TONE[id] ?? TONE.day;
// light jewels carry dark pictures
export const inkFor = (id: string) => (['finance', 'reports', 'staff', 'checklists', 'handbook', 'more', 'purchasing', 'me'].includes(id) ? '#2A1A0E' : '#fff');

// The website's own Arabic for these names (copied into apps.json with the lists).
const AR = data.ar as Record<string, string>;
// Arabic for the app's own tiles, which the website does not have.
const APP_AR: Record<string, string> = { 'POS till': 'جهاز البيع', 'Sell at the branch counter': 'البيع عند الكاشير في الفرع' };
export const trApp = (lang: 'en' | 'ar', s: string, n?: number) => {
  const w = lang === 'ar' ? (AR[s] ?? APP_AR[s] ?? s) : s;
  return n === undefined ? w : w.replace('{n}', String(n));
};
