// The office overviews (the website's AdminHome, FinanceHome and HrHome) and Cash Collection (cash.js).
// Pure functions only, so they can be tested without a phone.

export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'plain' | 'gold';
// One tile: a number or an amount, what it counts, and the website screen it opens.
export interface Tile { key: string; value: string; phrase: string; href: string; hot: boolean; vars?: Record<string, string | number> }

const money = (h: number | null | undefined) => (h == null ? '—' : ((Math.round(h) || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export { money as sarText };

// Which overview a role gets on the "Overview" screen.
export type Office = 'admin' | 'finance' | 'hr' | null;
export const officeOf = (role: string | undefined): Office =>
  (role === 'ADMIN' ? 'admin' : role === 'ACCOUNTANT' || role === 'CFO' ? 'finance' : role === 'HR_MANAGER' ? 'hr' : null);

// ── administrator (GET /api/admin/home) ──
export interface AdminHome { po_pending: number; payments_waiting: number; transfers_waiting?: number; users: number; waiting_password: number; branches: number; items: number; settings: { cutoff_time: string | null; cutoff_days: number } }
export function adminTiles(h: AdminHome): Tile[] {
  return [
    { key: 'po', value: String(h.po_pending), phrase: 'Purchase orders waiting for your approval', href: '#/po', hot: h.po_pending > 0 },
    { key: 'pay', value: String(h.payments_waiting), phrase: 'Payments waiting for your approval', href: '#/requests?status=APPROVED', hot: h.payments_waiting > 0 },
    { key: 'tr', value: String(h.transfers_waiting ?? 0), phrase: 'Stock requests waiting for your approval', href: '#/branch-stock?tab=transfers', hot: (h.transfers_waiting ?? 0) > 0 },
    { key: 'users', value: String(h.users), phrase: 'Active users', href: '#/users', hot: false },
    { key: 'pw', value: String(h.waiting_password), phrase: 'Have not chosen a password yet', href: '#/users', hot: h.waiting_password > 0 },
    { key: 'branches', value: String(h.branches), phrase: 'Branches', href: '#/branches', hot: false },
    { key: 'items', value: String(h.items), phrase: 'Active items', href: '#/items', hot: false },
  ];
}
export const CUTOFF_DAYS: Record<number, string> = { 1: 'The day before delivery', 0: 'On the delivery day', 2: 'Two days before delivery' };
// "16:00 · the day before delivery", or "No cut-off": returned as the time and the phrase, for translating.
export const cutoff = (s: AdminHome['settings']): { time: string | null; phrase: string } =>
  (s.cutoff_time ? { time: s.cutoff_time, phrase: CUTOFF_DAYS[s.cutoff_days] ?? '' } : { time: null, phrase: 'No cut-off' });

// ── accounts and the CFO (GET /api/finance/home) ──
export interface FinanceHome {
  month: string; today: string; requests_waiting: number; requests_to_pay: number; overdue_h: number; overdue_count: number; due_week_h: number;
  over_budget: number; waiting_owner: number; change_requests: number; bank_to_match: number; reminders: number;
  month_value_h: number; month_wh_h: number; month_fac_h: number; invoices_to_check: number; invoices_ready: number; maint_bills_ready: number; maint_bills_to_check: number;
  to_pay_h: number; paid_this_month_h: number; items_without_cost: number; last_closed: string | null; sales_price_waiting?: number; sales_to_invoice?: number; quotes_price_waiting?: number; quotes_accepted?: number; reopen_waiting?: number;
  top_branches: { branch_id: number; branch_name: string; wh_value_h: number; fac_value_h: number; returned_qty: number; returned_value_h: number; total_value_h: number }[];
}
// The same tiles, in the same order and with the same conditions, as the website.
export function financeTiles(h: FinanceHome, cfo: boolean, monthWord: (ym: string) => string): Tile[] {
  const out: Tile[] = [];
  const add = (show: unknown, key: string, value: string, phrase: string, href: string, hot: unknown) => { if (show) out.push({ key, value, phrase, href, hot: !!hot }); };
  const sum = `#/summary?from=${h.month}-01&to=${h.today}`;
  add(cfo, 'waiting', String(h.requests_waiting), 'Waiting for your approval', '#/requests?status=SUBMITTED', h.requests_waiting);
  add(cfo, 'topay', String(h.requests_to_pay), 'Approved — to pay', '#/requests?status=APPROVED', h.requests_to_pay);
  add(cfo && h.reopen_waiting, 'reopen', String(h.reopen_waiting), 'Months waiting for you to reopen', '#/periods', true);
  add(cfo && h.sales_price_waiting, 'dsprice', String(h.sales_price_waiting), 'Sales waiting for you to approve the price', '#/direct-sales', true);
  add(!cfo && h.sales_to_invoice, 'dsinv', String(h.sales_to_invoice), 'Sales ready for their invoice', '#/direct-sales', true);
  add(cfo && h.quotes_price_waiting, 'qtprice', String(h.quotes_price_waiting), 'Quotes waiting for you to approve the price', '#/company-sales?stage=PRICE', true);
  add(!cfo && h.quotes_accepted, 'qtacc', String(h.quotes_accepted), 'Accepted quotes that need accounts', '#/company-sales?stage=ACCOUNTS', true);
  add(true, 'overdue', money(h.overdue_h), 'Overdue to suppliers (SAR)', '#/payables', h.overdue_count);
  add(true, 'week', money(h.due_week_h), 'Due in the next 7 days (SAR)', '#/payables', false);
  add(h.over_budget, 'budget', String(h.over_budget), 'Budget areas over budget', '#/budgets', true);
  add(h.waiting_owner, 'owner', String(h.waiting_owner), 'Payments waiting for the administrator', '#/requests?status=APPROVED', false);
  add(h.change_requests, 'change', String(h.change_requests), 'Change requests waiting for the CFO', '#/change-requests', cfo);
  add(h.bank_to_match, 'bank', String(h.bank_to_match), 'Bank lines still to match', '#/bank', true);
  add(h.reminders, 'remind', String(h.reminders), 'Payment reminders not seen yet', '#/pay-calendar', true);
  add(true, 'month', money(h.month_value_h), 'Issued to branches this month (SAR)', sum, false);
  add(true, 'wh', money(h.month_wh_h), 'From warehouse (SAR)', sum, false);
  add(true, 'fac', money(h.month_fac_h), 'From factory (SAR)', sum, false);
  add(!cfo, 'inv', String(h.invoices_to_check), 'Supplier invoices to check (90 days)', '#/invoices?status=INCOMPLETE,TO_CHECK', h.invoices_to_check);
  add(!cfo, 'ready', String(h.invoices_ready + h.maint_bills_ready), 'Checked — ready for a payment request', '#/requests/new', h.invoices_ready + h.maint_bills_ready);
  add(!cfo, 'mbills', String(h.maint_bills_to_check), 'Maintenance bills to check', '#/maint-bills', h.maint_bills_to_check);
  add(!cfo, 'forcfo', String(h.requests_waiting), 'Requests waiting for CFO', '#/requests?status=SUBMITTED', false);
  add(true, 'open', money(h.to_pay_h), 'Open payment requests (SAR)', '#/requests?status=SUBMITTED,APPROVED', false);
  add(true, 'paid', money(h.paid_this_month_h), 'Paid this month (SAR)', '#/requests?status=PAID', false);
  add(true, 'nocost', String(h.items_without_cost), 'Items without a cost price', '#/costs?missing=1', !cfo && h.items_without_cost);
  add(true, 'closed', h.last_closed ? monthWord(h.last_closed) : '', 'Last closed month', '#/periods', false);
  return out;
}

// ── HR (GET /api/hr/home) ──
export interface HrHome {
  today: string;
  board?: { in: number; late: number; absent: number; not_in_yet: number; leave: number };
  waiting?: { kind: string; n: number }[]; team_waiting?: number; expiring?: number; phones?: number; docs_to_check?: number;
  headcount?: { active: number; saudization_pct: number } | null; custody_left?: number; last_run?: { id: number; month: string; status: string; net_h: number } | null;
}
export const PAYRUN_ST: Record<string, string> = { DRAFT: 'Draft', CHECKED: 'With the CFO', HR: 'With HR', CFO: 'With the CFO', APPROVED: 'Approved', PAID: 'Paid', REFUSED: 'Refused', CANCELLED: 'Cancelled' };
export function hrTiles(h: HrHome, hrManager: boolean, monthWord: (ym: string) => string): Tile[] {
  const out: Tile[] = [];
  const b = h.board, hc = h.headcount;
  const waiting = (h.waiting ?? []).reduce((a, x) => a + x.n, 0);
  if (b) out.push(
    { key: 'in', value: String(b.in), phrase: 'In today', href: '#/hr/board', hot: false },
    { key: 'late', value: String(b.late), phrase: 'Late today', href: '#/hr/board', hot: b.late > 0 },
    { key: 'notin', value: String(b.absent + b.not_in_yet), phrase: 'Not in', href: '#/hr/board', hot: b.absent > 0 },
    { key: 'leave', value: String(b.leave), phrase: 'On leave', href: '#/hr/board', hot: false });
  if (hrManager) out.push({ key: 'hrwait', value: String(waiting), phrase: 'Requests waiting for HR', href: '#/hr/requests', hot: waiting > 0 });
  if (h.team_waiting) out.push({ key: 'team', value: String(h.team_waiting), phrase: 'Waiting for you as manager', href: '#/hr/requests', hot: true });
  if (h.expiring !== undefined) out.push({ key: 'exp', value: String(h.expiring), phrase: 'Documents expiring in 30 days', href: '#/hr/documents', hot: h.expiring > 0 });
  if (h.phones) out.push({ key: 'phones', value: String(h.phones), phrase: 'New phones to approve', href: '#/hr/phones', hot: true });
  if (h.docs_to_check) out.push({ key: 'docs', value: String(h.docs_to_check), phrase: 'Documents to check', href: '#/hr/people', hot: true });
  if (hc) out.push(
    { key: 'active', value: String(hc.active), phrase: 'Working now', href: '#/hr/people', hot: false },
    { key: 'saudi', value: `${hc.saudization_pct}%`, phrase: 'Saudization', href: '#/hr/reports', hot: false });
  if (h.custody_left) out.push({ key: 'custody', value: String(h.custody_left), phrase: 'Left and still hold custody', href: '#/hr/custody', hot: true });
  if (h.last_run) out.push({ key: 'run', value: monthWord(h.last_run.month), phrase: PAYRUN_ST[h.last_run.status] ?? h.last_run.status, href: `#/hr/payroll/${h.last_run.id}`, hot: false });
  return out;
}

// ── Cash Collection (GET /api/cash) ──
export interface Closing { closing_id: string; business_date: string; terminal: string | null; closed_at: string | null; cashier: string; cash_h: number }
export interface Waiting { lw_branch: string; branch_name: string; closings: Closing[]; cash_h: number; oldest: string }
export interface Handover {
  id: number; branch_name: string; received_on: string; day_from: string; day_to: string; closings: number; expected_h: number; counted_h: number; diff_h: number;
  note: string | null; deposit_id: number | null; deposit_date: string | null; slip_no: string | null; by_name: string | null;
}
export interface Deposit { id: number; deposit_date: string; bank_name: string; bank: string | null; last4: string | null; slip_no: string | null; amount_h: number; handovers: number; by_name: string | null }
export interface Bank { id: number; name: string; bank_name: string | null; last4: string | null }
// a closing LazyWait changed after its cash was collected
export interface ChangedClosing { closing_id: string; branch_name: string; business_date: string; terminal: string | null; cashier: string; received_on: string; was_h: number; now_h: number; diff_h: number }
export interface CashView {
  from: string; to: string; waiting: Waiting[]; held: Handover[]; handovers: Handover[]; deposits: Deposit[]; banks: Bank[];
  totals: { waiting_h: number; held_h: number; short_h: number; over_h: number; deposited_h: number }; can: { record: boolean; accept?: boolean }; changed?: ChangedClosing[];
}
export const bankLabel = (b: { name: string; bank_name?: string | null; last4?: string | null }) => [b.name, b.bank_name, b.last4 ? `••${b.last4}` : ''].filter(Boolean).join(' · ');
export const cashTiles = (t: CashView['totals']): Tile[] => [
  { key: 'wait', value: money(t.waiting_h), phrase: 'Cash still at the branches (SAR)', href: '', hot: t.waiting_h > 0 },
  { key: 'held', value: money(t.held_h), phrase: 'Cash held, not in the bank yet (SAR)', href: '', hot: false },
  { key: 'short', value: money(-t.short_h), phrase: 'Short against the closings (SAR)', href: '', hot: t.short_h !== 0 },
  { key: 'dep', value: money(t.deposited_h), phrase: 'Deposited in this period (SAR)', href: '', hot: false },
];
// The total of what is ticked (closings or cash held).
export const chosenSum = <X>(list: X[], chosen: Set<string>, id: (x: X) => string, h: (x: X) => number) => list.reduce((s, x) => s + (chosen.has(id(x)) ? h(x) : 0), 0);
// Money as typed ("1,234.5") in halalas; null when it is not a number.
export function amountIn(s: string): number | null {
  const v = String(s ?? '').replace(/,/g, '').trim();
  if (!/^-?\d+(\.\d{0,2})?$/.test(v)) return null;
  return Math.round(Number(v) * 100);
}
// Counted against reported: what the collector must explain in a note.
export function countCheck(counted: string, expectedH: number): { h: number | null; diff: number | null; needsNote: boolean } {
  const h = amountIn(counted);
  if (h == null) return { h: null, diff: null, needsNote: false };
  return { h, diff: h - expectedH, needsNote: h !== expectedH };
}
