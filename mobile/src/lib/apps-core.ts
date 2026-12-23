// The rules that turn the website's lists into one person's applications. They mirror navFor() in
// spicymeal-wms/public/app.js and appList() in public/launcher.js. Kept apart from apps.ts so the tests
// can run them with the lists read from disk.
import type { User } from './api';

export type Screen = [href: string, label: string, icon: string];
export interface AppDef { id: string; name: string; icon: string; desc: string; screens?: string[]; sections?: [string, string[]][] }
export interface App {
  id: string; name: string; icon: string; desc: string; single: boolean;
  sections: [string | null, Screen[]][]; screens: Screen[];
}

export type UserLike = Pick<User, 'role'> & { warehouse_code?: string | null; staff_id?: number | null; team_size?: number };

export function navFor(NAV: Record<string, Screen[]>, me: UserLike): Screen[] {
  let nav = [...(NAV[me.role] ?? [])];
  if (me.role === 'WAREHOUSE_MANAGER' && me.warehouse_code === 'FAC') {
    nav = nav.map((n) => (n[0] === '#/supplier' ? ['#/supplier', 'Purchases', 'inbox'] : n));
    nav.splice(4, 0, ['#/plan', 'Production Plan', 'cal'], ['#/production', 'Production', 'cut'], ['#/recipes', 'Recipes', 'list'], ['#/yield-check', 'Yield Check', 'report']);
  } else if (me.role === 'WAREHOUSE_MANAGER') {
    nav = [...nav.slice(0, 3), ['#/drivers', 'Drivers', 'user'], ...nav.slice(3)];
  }
  return [...nav, ...hrNav(me), ...grNav(me)];
}

// Government Relations (iqamas, licences, vehicle papers, fees). Mirrors grNav() in public/gov.js.
export function grNav(me: UserLike): Screen[] {
  const all: Screen[] = [['#/gr', 'Government Relations', 'file'], ['#/gr/tasks', 'GR Tasks', 'check'], ['#/gr/fees', 'Government Fees', 'money']];
  if (['GR_OFFICER', 'ADMIN', 'HR_MANAGER'].includes(me.role)) return all;
  if (me.role === 'ACCOUNTANT' || me.role === 'CFO') return [all[2]];
  return [];
}

// The HR screens depend on the person: anyone with a staff file gets "Me", managers get their team, HR gets
// everything, accounts and the CFO get pay, the administrator gets the files. Mirrors hrNav() in public/hr.js.
export function hrNav(me: UserLike): Screen[] {
  const out: Screen[] = [];
  const team = (me.team_size ?? 0) > 0;
  if (me.staff_id) {
    if (me.role !== 'EMPLOYEE') out.push(['#/me/clock', 'Clock In & Out', 'clock']);
    out.push(['#/me/attendance', 'My Attendance', 'cal'], ['#/me/leave', 'My Leave', 'cal'], ['#/me/payslips', 'My Payslips', 'money'], ['#/me/requests', 'My Requests', 'list']);
  }
  if (me.role === 'HR_MANAGER') {
    out.push(['#/hr/board', 'Today', 'users'], ['#/hr/requests', 'Requests', 'check'], ['#/hr/people', 'Employees', 'user'], ['#/hr/attendance', 'Attendance Months', 'lock'], ['#/hr/leave-setup', 'Leave & Holidays', 'cal'],
      ['#/hr/payroll', 'Payroll', 'money'], ['#/hr/advances', 'Advances', 'money'], ['#/hr/custody', 'Cashier Custody', 'money'], ['#/hr/eosb', 'End of Service', 'file'], ['#/hr/documents', 'Employee Documents', 'file'],
      ['#/hr/sites', 'Workplaces', 'grid'], ['#/hr/phones', 'Clock-in Phones', 'user'], ['#/hr/reports', 'HR Reports', 'report'], ['#/hr/settings', 'HR Settings', 'gear']);
  } else if (me.role === 'ACCOUNTANT' || me.role === 'CFO') {
    out.push(['#/hr', 'HR Overview', 'home'], ['#/hr/people', 'Employees', 'user'], ['#/hr/payroll', 'Payroll', 'money'], ['#/hr/advances', 'Advances', 'money'], ['#/hr/custody', 'Cashier Custody', 'money'], ['#/hr/eosb', 'End of Service', 'file'], ['#/hr/reports', 'HR Reports', 'report']);
    if (team) out.push(['#/hr/board', 'My Team Today', 'users']);
    if (team || me.role === 'CFO') out.push(['#/hr/requests', me.role === 'CFO' ? 'Requests' : 'Team Requests', 'check']); // the CFO decides big advances
  } else if (me.role === 'ADMIN') {
    out.push(['#/hr', 'HR Overview', 'home'], ['#/hr/people', 'Employee Files', 'user'], ['#/hr/custody', 'Cashier Custody', 'money'], ['#/hr/documents', 'Employee Documents', 'file'], ['#/hr/sites', 'Workplaces', 'grid'], ['#/hr/reports', 'HR Reports', 'report']);
    if (team) out.push(['#/hr/board', 'My Team Today', 'users'], ['#/hr/requests', 'Team Requests', 'check']);
  } else if (team) {
    out.push(['#/hr/board', 'My Team Today', 'users'], ['#/hr/requests', 'Team Requests', 'check'], ['#/hr/people', 'My Team', 'user']);
  }
  return out;
}

export function appList(NAV: Record<string, Screen[]>, APPS: AppDef[], me: UserLike): App[] {
  const nav = navFor(NAV, me);
  const byKey = new Map(nav.map((n) => [n[0].slice(2), n]));
  const used = new Set<string>();
  const out: App[] = [];
  const add = (a: Pick<AppDef, 'id' | 'name' | 'icon' | 'desc'>, sections: [string | null, Screen[]][]) => {
    const screens = sections.flatMap(([, l]) => l);
    const one = screens.length === 1 ? screens[0] : null;
    out.push({ id: a.id, name: one ? one[1] : a.name, icon: one ? one[2] : a.icon, desc: one ? '' : a.desc, single: !!one, sections, screens });
  };
  for (const a of APPS) {
    const sections = (a.sections ?? [[null, a.screens ?? []]] as [string | null, string[]][])
      .map(([g, keys]) => [g, keys.map((k) => byKey.get(k)).filter((n): n is Screen => !!n)] as [string | null, Screen[]])
      .filter(([, l]) => l.length);
    if (!sections.length) continue;
    for (const [, l] of sections) for (const n of l) used.add(n[0]);
    add(a, sections);
  }
  const rest = nav.filter((n) => !used.has(n[0]));
  if (rest.length) add({ id: 'more', name: 'More', icon: 'grid', desc: 'Other screens you can open.' }, [[null, rest]]);
  return out;
}

