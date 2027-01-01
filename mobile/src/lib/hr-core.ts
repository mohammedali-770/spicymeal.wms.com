// HR for HR, managers, accounts, the CFO and the administrator, native (the website's public/hr.js): today's board,
// requests, employees and their files, attendance months, expiring documents, phones and workplaces.
// Pure functions only, so they can be tested without a phone.

export const isHrM = (role?: string) => role === 'HR_MANAGER';
export const hrPay = (role?: string) => ['HR_MANAGER', 'ACCOUNTANT', 'CFO'].includes(role ?? '');
export const hrFiles = (role?: string) => ['HR_MANAGER', 'ACCOUNTANT', 'CFO', 'ADMIN'].includes(role ?? '');

// ── types (what the API sends) ──
export interface BoardRow { staff_id: number; staff_no: string; name: string; place: string | null; shift: { label: string; from: string | null; to: string | null } | null; in: string | null; out: string | null; status: string[]; late_min: number }
export interface Board { day: string; totals: { scheduled: number; in: number; late: number; absent: number; not_in_yet: number; leave: number; missing: number }; rows: BoardRow[] }
export interface ReqRow { id: number; name: string | null; kind: string; label: string; data: Record<string, unknown>; created_at: string; status: string }
export interface Person {
  id: number; staff_no: string; name: string; name_en?: string | null; job_title: string | null; department?: string | null; place: string | null; manager_name: string | null;
  has_login: boolean | number; doc_alert: 'EXPIRED' | 'SOON' | null; next_expiry: string | null; missing: string[]; status?: string;
}
export interface People { team_only?: boolean; summary: { active: number; saudi: number; without_login: number; incomplete: number }; employees: Person[] }
export interface Salary { effective_from: string; basic_h: number; housing_h: number; transport_h: number; food_h: number; other_h: number; total_h: number; reason: string; by_name: string }
export interface StaffDoc { id: number; label: string; number: string | null; expiry_date: string | null; alert: 'EXPIRED' | 'SOON' | null; status: string; has_file: boolean | number }
export interface Profile {
  name_ar?: string | null; nationality?: string | null; saudi?: number | boolean; birth_date?: string | null; gender?: 'M' | 'F' | null; mobile?: string | null;
  emergency_name?: string | null; emergency_phone?: string | null; id_number?: string | null; passport_no?: string | null; border_no?: string | null;
  manager_staff_id?: number | null; manager_name?: string | null; start_date?: string | null; probation_end?: string | null; contract_type?: 'FIXED' | 'OPEN' | null;
  contract_start?: string | null; contract_end?: string | null; work_start?: string | null; work_end?: string | null; work_days?: string | null; geo_free?: number | boolean;
  bank_name?: string | null; iban?: string | null; gosi_no?: string | null; gosi_date?: string | null;
}
export interface PersonFile {
  team_view?: boolean;
  staff: { id: number; name: string; staff_no: string; job_title: string | null; place: string | null; status: string };
  profile: Profile | null; can: { edit: boolean; pay: boolean; photo?: boolean }; salaries?: Salary[]; photo_at?: string | null;
  logins: { id: number; name: string; username: string; role: string }[]; documents: StaffDoc[]; team: { id: number; name: string }[];
  devices?: { label: string | null; status: string; decided_at: string | null; created_at: string }[]; history: { at: string; by_name: string | null; summary: string }[];
  custody?: Custody;
}
export interface MonthState { closed: boolean; ended: boolean; record: { closed_by_name: string; closed_at: string } | null; waiting: unknown[] }
export interface MonthRow { staff_id: number; staff_no: string; name: string; place: string | null; worked_h: number; late_days: number; late_min: number; absent_days: number; missing_punch: number; leave_days: number; overtime_min: number }
export interface Expiring { staff_id: number; staff_no: string; name: string; place: string | null; label: string; number: string | null; expiry_date: string; expired: boolean; days_left: number }
export interface Sites { default_radius: number; places: { ref: string; label: string; site: { lat: number; lng: number; radius_m: number } | null }[] }
export interface Phone { id: number; staff_no: string; name: string; label: string | null; created_at: string; earlier: number }
export interface Settlement { years: number; wage_h: number; gratuity: { years: number; amount_h: number; share: number; full_h: number }; leave_days: number; leave_pay_h: number; advances_h: number; custody_h?: number; total_h: number; note: string }

// ── words ──
export const DEVICE_ST: Record<string, string> = { APPROVED: 'Approved', PENDING: 'Waiting for HR', REFUSED: 'Refused', REPLACED: 'Replaced' };
export const LEAVE_REASONS: [string, string][] = [['RESIGNED', 'Resigned'], ['ENDED', 'Ended by the company'], ['CONTRACT_END', 'Contract ended'], ['DISMISSED_ART80', 'Dismissed under Article 80'], ['OTHER', 'Other']];
export const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Administrator', BRANCH: 'Branch', WAREHOUSE_MANAGER: 'Warehouse manager', DRIVER: 'Driver', ACCOUNTANT: 'Accountant', CFO: 'CFO', MAINT_SUPERVISOR: 'Maintenance supervisor',
  TECHNICIAN: 'Technician', HR_MANAGER: 'HR manager', EMPLOYEE: 'Employee', CASH_COLLECTOR: 'Cash collector', MARKETING: 'Marketing', GR_OFFICER: 'Government relations', CALL_CENTER: 'Call centre', SCREEN: 'Menu screen',
};
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// "0,1,2" → ['Sun', 'Mon', 'Tue'] (words to translate)
export const workDays = (v: string | null | undefined) => (v ? v.split(',').map((d) => DAY_SHORT[Number(d)]).filter(Boolean) : []);

// The request tabs this person has, in the website's order.
export function requestTabs(me: { role?: string; team_size?: number; staff_id?: number | null }): [string, string][] {
  return [['', 'Waiting for me'], ...(me.team_size ? [['team', 'My team'] as [string, string]] : []), ...(me.staff_id ? [['mine', 'Mine'] as [string, string]] : []),
    ...(me.role === 'HR_MANAGER' || me.role === 'CFO' ? [['all', 'All'] as [string, string]] : [])];
}
// The employee list's search: number, name or English name.
export const personMatch = (p: Pick<Person, 'staff_no' | 'name' | 'name_en'>, q: string) => !q.trim() || `${p.staff_no} ${p.name} ${p.name_en ?? ''}`.toLowerCase().includes(q.trim().toLowerCase());
// The edit-file form values (strings), as the website fills them.
export function profileValues(p: Profile | null): Record<string, string> {
  const x = p ?? {};
  const str = (v: unknown) => (v == null ? '' : String(v));
  return {
    name_ar: str(x.name_ar), nationality: str(x.nationality), saudi: x.saudi ? '1' : '0', gender: str(x.gender), birth_date: str(x.birth_date), mobile: str(x.mobile),
    emergency_name: str(x.emergency_name), emergency_phone: str(x.emergency_phone), id_number: str(x.id_number), passport_no: str(x.passport_no), border_no: str(x.border_no),
    manager_staff_id: str(x.manager_staff_id), start_date: str(x.start_date), probation_end: str(x.probation_end), contract_type: str(x.contract_type), contract_start: str(x.contract_start),
    contract_end: str(x.contract_end), work_start: str(x.work_start), work_end: str(x.work_end), work_days: str(x.work_days), geo_free: x.geo_free ? '1' : '0',
    bank_name: str(x.bank_name), iban: str(x.iban), gosi_no: str(x.gosi_no), gosi_date: str(x.gosi_date),
  };
}
// A typed latitude / longitude: a number within range, or null.
export function coord(v: string, max: number): number | null {
  const n = Number(String(v).trim().replace(',', '.'));
  return v.trim() !== '' && Number.isFinite(n) && Math.abs(n) <= max ? n : null;
}
// The first of this month (where a pay change starts by default).
export const firstOfMonth = (today: string) => `${today.slice(0, 8)}01`;

// ── pay: payroll, advances, end of service, leave setup, reports, settings ──
export const PAY_KEYS = ['basic_h', 'allowances_h', 'overtime_h', 'additions_h', 'absence_h', 'late_h', 'sick_h', 'other_ded_h', 'gosi_emp_h', 'advance_h'] as const;
export interface PayLine {
  id: number; staff_id: number; staff_no: string; name: string; place: string | null; basic_h: number; allowances_h: number; overtime_h: number; additions_h: number; absence_h: number;
  late_h: number; sick_h: number; other_ded_h: number; gosi_emp_h: number; gosi_er_h: number; advance_h: number; gross_h: number; net_h: number;
  detail: { paid_days: number; notes?: string[]; late_min?: number; late_days?: number; late_worth_h?: number; late_choice?: boolean | null };
}
export interface Payrun {
  run: { id: number; month: string; status: string; people: number; pay_date: string | null; paid_date: string | null; created_by_name: string; checked_by_name: string | null; approved_by_name: string | null };
  lines: PayLine[]; items: { id: number; staff_no: string; name: string; kind: 'ADD' | 'DEDUCT'; amount_h: number; reason: string }[];
  totals: Record<string, number>; notes: { staff_no: string; name: string; notes: string[] }[]; redo?: boolean;
  can: { edit: boolean; check: boolean; approve: boolean; paid: boolean; cancel: boolean; send_back: boolean; bank_file: boolean };
  late?: { on: boolean; free_min: number };
}
// What the lateness card says about a person: HR's choice, or the setting that applies until HR chooses.
export const lateChoice = (l: PayLine, on: boolean) => (l.detail.late_choice === true ? 'Deducted' : l.detail.late_choice === false ? 'Not deducted' : on ? 'Not chosen: deducted by the setting' : 'Not chosen: not deducted by the setting');
export interface PayrunRow { id: number; month: string; people: number; gross_h: number; net_h: number; gosi_er_h: number; status: string; paid_date: string | null }
export interface Advance { id: number; staff_no: string; name: string; amount_h: number; months: number; paid_date: string | null; repaid_h: number; left_h: number; pauses: { month: string; reason: string }[] }
export interface SettlementRow { id: number; staff_no: string; name: string; last_day: string; gratuity_h: number; leave_pay_h: number; advances_h: number; total_h: number; status: string; custody_h?: number }
export interface Eosb { as_of: string; total_h: number; rows: { staff_id: number; staff_no: string; name: string; place: string | null; start_date: string | null; years: number; full_h: number }[] }
export interface LeaveType { id: number; name: string; name_ar: string | null; days: number; days_after5: number | null; counts: 'WORK' | 'CAL'; pay: 'FULL' | 'UNPAID' | 'SICK'; per: 'YEAR' | 'EVENT' | 'ONCE'; needs_doc: boolean; min_service_months: number; active: boolean }
export interface LeaveBal { id: number; staff_no: string; name: string; annual: { known: boolean; since: string; earned: number; opening: number; used: number; pending: number; available: number; over_carry?: number } | null }
export interface Headcount { active: number; saudi: number; saudization_pct: number; joiners: number; leavers: number; by_department: { name: string; people: number; saudi: number }[]; by_place: { name: string; people: number; saudi: number }[] }
export interface PayCost { months: { month: string; gross_h: number; overtime_h: number; gosi_er_h: number; cost_h: number; net_h: number }[] }
export const LEAVE_PAY: Record<string, string> = { FULL: 'Full pay', UNPAID: 'Unpaid', SICK: 'Sick tiers (30 full, 60 at 75%, 30 unpaid)' };
export const LEAVE_PER: Record<string, string> = { YEAR: 'Each year', EVENT: 'Each time', ONCE: 'Once in service' };
// The HR settings form, as the website groups it: [section, [key, words, kind]].
export const SETTINGS_FORM: [string, [string, string, 'number' | 'decimal' | 'text' | 'yesno'][]][] = [
  ['Attendance', [['grace_min', 'Late after (minutes)', 'number'], ['early_min', 'Left early when out before the end by (minutes)', 'number'], ['missing_after_h', 'Missing punch when not out this many hours after the shift', 'number'],
    ['extra_min', 'Extra time after (minutes)', 'number'], ['radius_m', 'Default distance from the pin (m)', 'number'], ['fix_days', 'Fixes can be asked within (days)', 'number']]],
  ['Pay', [['day_hours', 'Working hours a day', 'number'], ['ot_rate_pct', 'Overtime rate (% of the hourly wage; 150 = hourly + 50% of basic)', 'number'], ['ot_cap_h', 'Overtime warning above (hours a month)', 'number'],
    ['late_deduct', 'Deduct lateness (the starting choice; HR chooses for each person in the payroll)', 'yesno'], ['late_free_min', 'Minutes late a month not deducted', 'number'], ['advance_cfo_over', 'Advances above this need the CFO (SAR)', 'number'], ['advance_max_months', 'Advance repaid over at most (months)', 'number']]],
  ['Annual leave', [['carry_max_days', 'Unused days carried into the next service year, at most', 'number']]],
  ['GOSI', [['gosi_saudi_emp_pct', 'Saudi: employee %', 'decimal'], ['gosi_saudi_er_pct', 'Saudi: company %', 'decimal'], ['gosi_other_emp_pct', 'Non-Saudi: employee %', 'decimal'], ['gosi_other_er_pct', 'Non-Saudi: company %', 'decimal'],
    ['gosi_min_wage', 'Lowest wage counted (SAR)', 'number'], ['gosi_max_wage', 'Highest wage counted (SAR)', 'number']]],
  ['Documents and letters', [['doc_alert_days', 'Warn this many days before expiry (comma-separated)', 'text'], ['company_name', 'Company name', 'text'], ['company_name_ar', 'Company name in Arabic', 'text'], ['letter_signatory', 'Letters signed by', 'text']]],
];
// Settings as the form's strings (arrays joined with commas, yes/no as true/false).
export const settingValues = (s: Record<string, unknown>) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v == null ? '' : String(v)]));
// Back to what the server takes: numbers stay text (the server checks them), late_deduct is a yes/no.
export const settingsBody = (v: Record<string, string>) => ({ ...v, late_deduct: v.late_deduct === 'true' });
// The months a new payroll can be for: this month and the five before, newest first.
export function payMonths(today: string, n = 6): string[] {
  const out: string[] = []; let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  for (let i = 0; i < n; i++) { out.push(`${y}-${String(m).padStart(2, '0')}`); m--; if (!m) { m = 12; y--; } }
  return out;
}
// The next three months from this one (for pausing an advance).
export function nextMonths(today: string, n = 3): string[] {
  const out: string[] = []; let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  for (let i = 0; i < n; i++) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
// Deductions of a payroll line or the totals: gross less net.
export const deductions = (x: { gross_h: number; net_h: number }) => x.gross_h - x.net_h;

// ── links from the website's addresses to the native screens ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function hrRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpMatchArray | null;
  if ((m = path.match(/^#\/hr\/attendance\/(\d+)$/))) return { pathname: '/me/attendance', params: { ...query, staff: m[1] } };
  if ((m = path.match(/^#\/hr\/people\/(\d+)$/))) return { pathname: '/hr/person/[id]', params: { id: m[1] } };
  if ((m = path.match(/^#\/hr\/requests\/(\d+)$/))) return { pathname: '/me/request/[id]', params: { id: m[1] } };
  if ((m = path.match(/^#\/hr\/letters\/(\d+)$/))) return { pathname: '/me/letter/[id]', params: { id: m[1] } };
  if (path === '#/hr/payslip' && query.run) return { pathname: '/me/payslips', params: { run: query.run, ...(query.staff ? { staff: query.staff } : {}) } };
  if (path === '#/me/leave' && query.staff) return { pathname: '/me/leave', params: { staff: query.staff } };
  if ((m = path.match(/^#\/hr\/reviews\/(\d+)$/))) return { pathname: '/hr/review/[id]', params: { id: m[1] } };
  if ((m = path.match(/^#\/(?:hr|me)\/warnings\/(\d+)$/))) return { pathname: '/hr/warning/[id]', params: { id: m[1] } };
  if (path === '#/hr/reviews') return { pathname: '/hr/reviews' };
  if (path === '#/hr/awards') return { pathname: '/hr/awards', params: query };
  if (path === '#/hr') return { pathname: '/office', params: { view: 'hr' } };
  if (path === '#/hr/swaps') return { pathname: '/me/swaps' };
  if (path === '#/hr/board') return { pathname: '/hr/board', params: query };
  if (path === '#/hr/requests') return { pathname: '/hr/requests', params: query };
  if (path === '#/hr/people') return { pathname: '/hr/people', params: query };
  if (path === '#/hr/attendance' && hrFiles(role)) return { pathname: '/hr/months', params: query };
  if (path === '#/hr/documents' && hrFiles(role)) return { pathname: '/hr/documents', params: query };
  if (path === '#/hr/phones' && isHrM(role)) return { pathname: '/hr/phones' };
  if ((m = path.match(/^#\/hr\/payroll\/(\d+)$/)) && hrPay(role)) return { pathname: '/hr/payrun/[id]', params: { id: m[1] } };
  if (path === '#/hr/payroll' && hrPay(role)) return { pathname: '/hr/payroll' };
  if (path === '#/hr/advances' && hrPay(role)) return { pathname: '/hr/advances' };
  if (path === '#/hr/eosb' && hrPay(role)) return { pathname: '/hr/eosb' };
  if (path === '#/hr/custody' && hrFiles(role)) return { pathname: '/hr/custody' };
  if (path === '#/hr/leave-setup') return { pathname: '/hr/leave-setup' };
  if (path === '#/hr/reports' && hrFiles(role)) return { pathname: '/hr/reports' };
  if (path === '#/hr/settings' && hrFiles(role)) return { pathname: '/hr/settings' };
  if (path === '#/hr/sites' && (isHrM(role) || role === 'ADMIN')) return { pathname: '/hr/sites' };
  return null;
}

// ── cashier custody: the change money a cashier carries (GET /api/hr/custody, and custody on a person's file) ──
export interface CustodyEntry { id: number; kind: 'GIVEN' | 'RETURNED'; amount_h: number; day: string; note: string | null; by_name: string; cancelled_at: string | null; cancel_reason: string | null; cancelled_by_name?: string | null }
export interface Custody { held_h: number; entries: CustodyEntry[] }
export interface CustodyPerson { id: number; staff_no: string; name: string; job_title: string | null; status: string; left_on: string | null; place: string | null; start_date: string | null;
  held_h: number; records: number; given_on: string | null; returned_on: string | null }
export interface CustodyList { holding: CustodyPerson[]; returned: CustodyPerson[]; not_recorded: CustodyPerson[]; totals: { held_h: number; people: number; left: number; left_h: number } }
// the sheet values for recording custody given or returned: a return starts at what is held, a first given at the start date
export function custodyStart(kind: 'GIVEN' | 'RETURNED', held_h: number, today: string, startDate?: string | null) {
  const day = kind === 'GIVEN' && startDate && startDate <= today ? startDate : today;
  return { amount: kind === 'RETURNED' && held_h > 0 ? (held_h / 100).toFixed(2) : '', day };
}

// ── where HR money is paid from (the website's paySourceFields) ──
// The bank account of a transfer, the petty cash box of cash: asked only once the company has one, then the server insists.
export interface PaySources { banks: { id: number; name: string; last4: string | null }[]; boxes: { id: number; name: string }[] }
export function paySourceFields(src: PaySources, kinds: ('BANK' | 'CASH')[], t: (p: string) => string, back = false) {
  const both = kinds.length > 1;
  const field = (name: string, label: string, options: { value: string; label: string }[]) => ({ name, label: t(label), kind: 'choose' as const, required: !both, value: options.length === 1 ? options[0].value : undefined, options });
  return [
    ...(kinds.includes('BANK') && src.banks.length ? [field('bank_account_id', both ? 'Bank account (if by bank transfer)' : 'Paid from bank account', src.banks.map((b) => ({ value: String(b.id), label: `${b.name}${b.last4 ? ` ····${b.last4}` : ''}` })))] : []),
    ...(kinds.includes('CASH') && src.boxes.length ? [field('box_id', both ? 'Petty cash box (if in cash)' : back ? 'Petty cash box the cash goes back to' : 'Petty cash box the cash comes from', src.boxes.map((b) => ({ value: String(b.id), label: b.name })))] : []),
  ];
}
