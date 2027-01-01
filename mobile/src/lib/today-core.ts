// "My Day": the first screen for everyone but drivers and clock-only staff. It gathers what the website shows across
// #/home (the role's overview), #/inbox, #/calendar and the bell: the clock, messages waiting, today's calendar,
// the latest notifications, and the role's own to-do (branch: today's order and deliveries; warehouse or factory
// manager: the overview tiles). Pure logic, so it can be tested without a phone.
import type { CalItem } from './calendar-core';

export interface Counts { unread_notifications: number; unread_threads: number; open_requests_for_me: number }
export interface Notice { id: number; kind: string; title: string; body: string | null; link: string | null; thread_id: number | null; event_id: number | null; created_at: string; read_at: string | null }
export interface Notices extends Counts { notifications: Notice[] }

// /api/branch/home (services.js branchHome)
export interface OrderLite {
  id: number; status: string; too_late?: boolean; discrepancies?: number; reject_reason?: string | null; accepted_at?: string | null;
  lines: unknown[]; totals: { requested: number; accepted: number; received?: number };
}
export interface BranchHome {
  today: string; branch: { branch_code: string; branch_name: string };
  today_orders: { source: { id: number; name: string; code: string }; order: OrderLite | null }[];
  last_accepted: (OrderLite & { order_date: string; source_code: string; source_name: string }) | null;
  to_receive: { id: number; order_date: string; source_name: string; source_code: string }[];
}
// /api/manager/home (services.js managerHome)
export interface ManagerHome {
  today: string; source: { id: number; name: string; code: string };
  counts: Record<'submitted_today' | 'waiting_approval' | 'accepted_today' | 'waiting_assignment' | 'waiting_dispatch' | 'waiting_receiving' | 'receiving_differences' | 'branches_not_submitted' | 'to_reorder' | 'expiring' | 'short_unexplained' | 'returns_waiting', number>;
  alerts: { item_id: number; item_code: string; item_name: string; kind: 'OUT' | 'REORDER' | 'SHORT'; stock: number }[];
}

export type RoleHome = 'branch' | 'manager' | null;
export const roleHome = (role: string | undefined): RoleHome => (role === 'BRANCH' ? 'branch' : role === 'WAREHOUSE_MANAGER' ? 'manager' : null);

export const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
export const riyadhHour = (at = new Date()) => (at.getUTCHours() + 3) % 24;

// The website's order badge words (STATUS_LABEL in public/app.js).
export const ORDER_STATUS: Record<string, [string, 'ok' | 'warn' | 'bad' | 'info' | 'plain' | 'gold']> = {
  DRAFT: ['Draft', 'warn'], SUBMITTED: ['Submitted', 'info'], ACCEPTED: ['Accepted', 'ok'], ASSIGNED: ['Assigned', 'gold'],
  DISPATCHED: ['Dispatched', 'gold'], RECEIVED: ['Received', 'ok'], REJECTED: ['Rejected', 'bad'],
};

export interface Todo { key: string; phrase: string; vars?: Record<string, string | number>; href: string; tone: 'bad' | 'warn' | 'ok' | 'plain'; action?: string; status?: string }

// A branch's day: deliveries to receive first, then today's order (one order covers the factory and the warehouse).
export function branchTodos(h: BranchHome): Todo[] {
  const out: Todo[] = h.to_receive.map((r) => ({
    key: `r${r.id}`, phrase: '{src} delivery on the way', vars: { src: srcWord(r.source_code) }, href: `#/receive/${r.id}`, tone: 'warn', action: 'Receive',
  }));
  const anyToday = h.today_orders.some(({ order: o }) => o && !o.too_late);
  const link = anyToday ? `#/order/day/${h.today}` : '#/order/new';
  for (const { source, order: o } of h.today_orders) {
    const src = srcWord(source.code);
    const n = o ? o.lines.length : 0;
    if (!o) out.push({ key: `s${source.id}`, phrase: "{src}: today's order not started", vars: { src }, href: link, tone: 'warn', action: 'Order for today' });
    else if (o.status === 'DRAFT' && o.too_late) out.push({ key: `s${source.id}`, phrase: '{src}: draft too late to send', vars: { src }, href: '#/order/new', tone: 'bad', action: 'Order for another day', status: 'DRAFT' });
    else if (o.status === 'DRAFT') out.push({ key: `s${source.id}`, phrase: '{src}: draft with {n} items, not sent yet', vars: { src, n }, href: link, tone: 'warn', action: 'Continue & submit', status: 'DRAFT' });
    else if (o.status === 'REJECTED') out.push({ key: `s${source.id}`, phrase: '{src}: order rejected', vars: { src }, href: `#/orders/${o.id}`, tone: 'bad', action: 'View details', status: 'REJECTED' });
    else out.push({ key: `s${source.id}`, phrase: '{src}: {n} items ordered', vars: { src, n }, href: `#/orders/${o.id}`, tone: 'ok', action: 'View details', status: o.status });
  }
  return out;
}

// The warehouse or factory manager's overview tiles, the ones worth acting on first ("hot" when not zero).
export interface Tile { key: string; value: number; phrase: string; href: string; hot: boolean }
export function managerTiles(h: ManagerHome): Tile[] {
  const c = h.counts, d = h.today;
  const all: [keyof ManagerHome['counts'], string, string, boolean][] = [
    ['waiting_approval', 'Waiting for approval', '#/orders?status=SUBMITTED', true],
    ['waiting_assignment', 'Need a driver', '#/picking', true],
    ['waiting_dispatch', 'Waiting for dispatch', '#/picking', true],
    ['to_reorder', 'Items to reorder', '#/inventory?filter=reorder', true],
    ['expiring', 'Expired or expiring this week', '#/expiry', true],
    ['receiving_differences', 'Received with differences (14 days)', '#/orders?status=RECEIVED&diff=1', true],
    ['short_unexplained', 'Short items without a reason', '#/short-deliveries', true],
    ['returns_waiting', 'Returns from branches to confirm', '#/returns', true],
    ['submitted_today', "Today's submitted orders", `#/orders?date=${d}`, false],
    ['accepted_today', 'Accepted today', `#/orders?date=${d}&status=ACCEPTED,ASSIGNED,DISPATCHED,RECEIVED`, false],
    ['waiting_receiving', 'Waiting for branch receiving', '#/orders?status=DISPATCHED', false],
    ['branches_not_submitted', 'Branches not ordered today', `#/orders?date=${d}`, false],
  ];
  return all.map(([k, phrase, href, hot]) => ({ key: k, value: c[k] ?? 0, phrase, href, hot: hot && (c[k] ?? 0) > 0 }));
}

export const srcWord = (code: string | undefined) => (code?.toUpperCase().startsWith('F') ? 'Factory' : 'Warehouse');

// Today's calendar: all-day entries first, then by start time; finished request deadlines last.
export function todayItems(items: CalItem[], day: string): CalItem[] {
  return items
    .filter((i) => i.start.slice(0, 10) <= day && (i.end || i.start).slice(0, 10) >= day)
    .sort((a, b) => Number(!!a.done) - Number(!!b.done) || Number(b.all_day) - Number(a.all_day) || a.start.localeCompare(b.start));
}

// A notification's link (#/inbox/12, #/calendar?open=5, #/orders/3 …) to where it opens in the app.
export function noticeTarget(n: Pick<Notice, 'link' | 'thread_id' | 'event_id'>): { native: 'inbox' | 'calendar'; id: number } | { web: string } | null {
  if (n.thread_id) return { native: 'inbox', id: n.thread_id };
  if (n.event_id) return { native: 'calendar', id: n.event_id };
  const m = /^#\/inbox\/(\d+)/.exec(n.link || '');
  if (m) return { native: 'inbox', id: Number(m[1]) };
  return n.link && n.link.startsWith('#/') && n.link !== '#/home' ? { web: n.link } : null;
}
