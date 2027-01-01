// Where a website link opens in the app. Every screen of the app is native: a link is matched to its screen here,
// and a link with no screen in the app (none should be left) opens a plain "not in the app" page, never the website.
// Kept apart from Launcher.tsx so the tests can check every role's every screen and every notification link.
import type { NativeRoute } from './orders-core.ts';
import { ordersRoute } from './orders-core.ts';
import { stockRoute } from './stock-core.ts';
import { buyRoute } from './buy-core.ts';
import { mailRoute } from './mail-core.ts';
import { maintRoute } from './maint-reg-core.ts';
import { hrRoute } from './hr-core.ts';
import { payRoute } from './pay-core.ts';
import { rcRoute } from './rc-core.ts';
import { setupRoute } from './setup-core.ts';
import { bankRoute } from './bank-core.ts';
import { booksRoute } from './books-core.ts';
import { payRepRoute } from './payrep-core.ts';
import { finStockRoute } from './finstock-core.ts';
import { prodRoute } from './prod-core.ts';
import { reportRoute } from './report-core.ts';
import { siRoute } from './si-core.ts';
import { aiRoute } from './ai-core.ts';
import { crmRoute } from './crm-core.ts';
import { mktRoute } from './mkt-core.ts';
import { mscRoute } from './msc-core.ts';
import { socialRoute } from './social-core.ts';
import { smaRoute } from './sma-core.ts';
import { schedRoute } from './sched-core.ts';
import { adminRoute } from './admin-core.ts';
import { admin2Route } from './admin2-core.ts';
import { grRoute } from './gr-core.ts';
import { quotesRoute } from './quotes-core.ts';
import { directSalesRoute } from './directsales-core.ts';
import { companySalesRoute } from './companysales-core.ts';
import { locateRoute } from './locate-core.ts';
import { moneyInRoute } from './moneyin-core.ts';
import { claimsRoute } from './claims-core.ts';
import { posOfficeRoute } from './posoffice-core.ts';
import { staffRoute } from './staff-core.ts';
import { complaintRoute } from './complaints-core.ts';
import { tillWatchRoute } from './tillwatch-core.ts';
import { towerRoute } from './tower-core.ts';
import { reportMailRoute } from './reportmail-core.ts';
import { loyaltyRoute } from './stamps-core.ts';
import { checklistRoute } from './checklists-core.ts';
import { signRoute } from './sign-core.ts';
import { handbookRoute } from './handbook-core.ts';
import { priceCheckRoute } from './prices-core.ts';
import { callsRoute } from './calls-core.ts';
import { binvRoute } from './binv-core.ts';

export const POS_HREF = '#app/pos';
// Fixed screens by role; screens with parameters are worked out by each part's own route function below.
export const NATIVE: Record<string, Record<string, string>> = {
  DRIVER: { '#/home': '/driver', '#/tasks': '/driver/tasks', '#/me/clock': '/driver/clock', '#/maintenance': '/maint', '#/maintenance/new': '/maint/new' },
  EMPLOYEE: { '#/home': '/home/clock' },
  ALL: { '#/me/clock': '/home/clock', '#/inbox': '/inbox', '#/calendar': '/calendar',
    '#/me/attendance': '/me/attendance', '#/me/leave': '/me/leave', '#/me/swaps': '/me/swaps', '#/me/payslips': '/me/payslips', '#/me/requests': '/me/requests' },
  // My Day is the overview of the branch and the warehouse manager; the other roles have their own overviews.
  BRANCH: { '#/home': '/home', [POS_HREF]: '/pos', '#/maintenance': '/maint', '#/maintenance/new': '/maint/new' },
  WAREHOUSE_MANAGER: { '#/home': '/home', '#/maintenance': '/maint', '#/maintenance/new': '/maint/new' },
  // Maintenance: the supervisor's overview and job list, the technician's jobs.
  MAINT_SUPERVISOR: { '#/home': '/maint', '#/jobs': '/maint/jobs', '#/maintenance/new': '/maint/new' },
  TECHNICIAN: { '#/home': '/maint' },
  // The office overviews and Cash Collection.
  ADMIN: { [POS_HREF]: '/pos', '#/home': '/office', '#/cash': '/cash' },
  ACCOUNTANT: { '#/home': '/office', '#/cash': '/cash' },
  CFO: { '#/home': '/office', '#/cash': '/cash' },
  HR_MANAGER: { '#/home': '/office' },
  CASH_COLLECTOR: { '#/home': '/cash' },
  GR_OFFICER: { '#/home': '/gr' },
  CALL_CENTER: { '#/home': '/calls' },
};

// Links the server sends in notifications that are not menu entries on the website either: the closest screen.
const ALIAS: Record<string, string> = { '#/hr/settlements': '#/hr/eosb', '#/hr/team': '#/hr/board', '#/me': '#/home', '#/panel': '#/home' };

const routeOf = (href: string, role?: string): NativeRoute | null => {
  const [path, q = ''] = href.split('?');
  const fixed = role ? NATIVE[role]?.[href] ?? NATIVE.ALL[href] : undefined;
  if (fixed) return { pathname: fixed };
  // a message, and a calendar day or event (the bell's links)
  const thread = /^#\/inbox\/(\d+)$/.exec(path);
  if (thread) return { pathname: '/inbox/[id]', params: { id: thread[1] } };
  if (path === '#/calendar') {
    const query = new URLSearchParams(q);
    const open = query.get('open'), day = query.get('day');
    if (open && /^\d+$/.test(open)) return { pathname: '/calendar/[id]', params: { id: open } };
    return day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? { pathname: '/calendar', params: { day } } : { pathname: '/calendar' };
  }
  return callsRoute(href, role) ?? towerRoute(href, role) ?? binvRoute(href, role) ?? signRoute(href, role) ?? ordersRoute(href, role) ?? stockRoute(href, role) ?? buyRoute(href, role) ?? mailRoute(href) ?? maintRoute(href, role) ?? hrRoute(href, role) ?? payRoute(href, role) ?? rcRoute(href, role) ?? setupRoute(href, role) ?? bankRoute(href, role) ?? payRepRoute(href, role) ?? booksRoute(href, role) ?? finStockRoute(href, role) ?? prodRoute(href, role) ?? reportRoute(href, role) ?? complaintRoute(href, role) ?? checklistRoute(href, role) ?? handbookRoute(href) ?? priceCheckRoute(href, role) ?? tillWatchRoute(href, role) ?? reportMailRoute(href, role) ?? loyaltyRoute(href, role) ?? siRoute(href, role) ?? aiRoute(href, role) ?? crmRoute(href, role) ?? mktRoute(href, role) ?? mscRoute(href, role) ?? socialRoute(href, role) ?? smaRoute(href, role) ?? staffRoute(href, role) ?? schedRoute(href, role) ?? adminRoute(href, role) ?? admin2Route(href, role) ?? posOfficeRoute(href, role) ?? quotesRoute(href, role) ?? directSalesRoute(href, role) ?? companySalesRoute(href, role) ?? locateRoute(href, role) ?? moneyInRoute(href, role) ?? claimsRoute(href, role) ?? grRoute(href, role);
};
/** The app screen for a website link, or null when the app has none for this person. */
export function nativeRoute(href: string, role?: string): NativeRoute | null {
  return routeOf(href, role) ?? (ALIAS[href.split('?')[0]] ? routeOf(ALIAS[href.split('?')[0]], role) : null);
}
