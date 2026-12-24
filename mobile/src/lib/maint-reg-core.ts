// Maintenance registers, native (the website's public/maintenance.js and public/assets.js): schedules, licenses and
// documents, technicians, costs, contractor bills, vehicles and equipment, and the Asset Register.
// Pure functions only, so they can be tested without a phone.
import type { JobRow, Tone } from './maint-core';

// ── words and badge colours, as on the website ──
export const DOC_STATE: Record<string, [string, Tone]> = { VALID: ['Valid', 'ok'], EXPIRING: ['Expiring soon', 'warn'], EXPIRED: ['Expired', 'bad'], INACTIVE: ['Inactive', 'plain'] };
export const BILL_STATE: Record<string, [string, Tone]> = {
  INCOMPLETE: ['Needs invoice no.', 'plain'], TO_CHECK: ['To check', 'info'], MATCHED: ['Checked', 'ok'], IN_REQUEST: ['In payment request', 'gold'], PAID: ['Paid', 'ok'],
};
export const A_STATE: Record<string, [string, Tone]> = { IN_SERVICE: ['Working', 'ok'], OUT_OF_ORDER: ['Out of order', 'bad'], UNDER_REPAIR: ['Under repair', 'warn'], RETIRED: ['Retired', 'plain'] };
export const W_STATE: Record<string, [string, Tone]> = { VALID: ['Under warranty', 'ok'], ENDING: ['Warranty ending', 'warn'], EXPIRED: ['Warranty ended', 'plain'] };
export const BOOKS_FLAG: Record<string, [string, Tone]> = {
  NOT_IN_BOOKS: ['Not in Fixed Assets', 'info'], RETIRED_STILL_IN_BOOKS: ['Retired, still in the books', 'bad'], LEFT_BOOKS_STILL_USED: ['Sold in the books, still in use', 'bad'],
};
export const FA_STATE: Record<string, string> = { IN_USE: 'In use', DISPOSED: 'Sold or written off', CANCELLED: 'Cancelled' };
export const FA_PLACE: Record<string, string> = { HEAD_OFFICE: 'Company / head office', WAREHOUSE: 'Warehouse', FACTORY: 'Factory' };

export const DOC_TABS: [string, string][] = [['', 'All'], ['EXPIRED', 'Expired'], ['EXPIRING', 'Expiring soon'], ['VALID', 'Valid']];
export const BILL_TABS: [string, string][] = [['INCOMPLETE,TO_CHECK', 'Needs checking'], ['MATCHED', 'Checked'], ['IN_REQUEST', 'In payment request'], ['PAID', 'Paid'], ['', 'All']];
export const REGISTER_TABS: [string, string][] = [['', 'In use'], ['gaps', 'To look at'], ['retired', 'Retired']];
export const UNITS: [string, string][] = [['DAY', 'Days'], ['WEEK', 'Weeks'], ['MONTH', 'Months']];

// ── types (what the API sends) ──
export interface Schedule {
  id: number; title: string; category: string; category_label: string; priority: string; details: string | null; active: number | boolean;
  location_type: string; branch_id: number | null; asset_id: number | null; location_name: string; asset_name: string | null; asset_retired?: number | boolean | null;
  every_n: number; every_unit: 'DAY' | 'WEEK' | 'MONTH'; next_due: string; lead_days: number;
  tech_id: number | null; contractor_id: number | null; tech_name: string | null; contractor_name: string | null; open_job_id: number | null; jobs: number;
}
export interface Doc {
  id: number; doc_type: string; title: string; reference_no: string | null; issued_on: string | null; expires_on: string; remind_days: number; notes: string | null;
  active: number | boolean; status: string; days_left: number; location_type: string; branch_id: number | null; asset_id: number | null;
  location_name: string; asset_name: string | null; asset_tag: string | null; open_job_id: number | null; open_job_number: string | null;
}
export interface Tech { id: number; name: string; email: string; active: number | boolean; open_jobs: number; overdue: number; done_30d: number }
export interface CostGroup { label: string; jobs: number; cost_h: number }
export interface CostJob extends JobRow { cost_h: number | null; parts_h: number | null; total_h: number | null; done_at: string | null; invoice_no: string | null }
export interface Costs {
  from: string; to: string; no_cost: number; total_h: number; contractor_h: number; parts_h: number; jobs: CostJob[];
  by_category: CostGroup[]; by_location: CostGroup[]; by_contractor: CostGroup[]; by_asset: CostGroup[];
}
export interface Bill extends JobRow { cost_h: number | null; invoice_no: string | null; bill_state: string | null; request_id: number | null; request_number: string | null; done_at: string | null }
export interface Asset {
  id: number; code: string | null; name: string; kind: 'VEHICLE' | 'EQUIPMENT'; category: string | null; type_label: string | null;
  brand: string | null; model: string | null; tag: string | null; location_type: string; branch_id: number | null; branch_name: string | null; place: string | null;
  driver_id: number | null; driver_name: string | null; status: string; purchase_date: string | null; supplier_id: number | null; supplier_name: string | null;
  warranty_until: string | null; warranty_state: string | null; notes: string | null; jobs: number; open_jobs: number; cost_h: number;
}
export interface BookLine { id: number; code: string; name: string; acquired_date: string; cost_h: number; accumulated_h: number; book_value_h: number; monthly_h: number; status: string; fully_depreciated: boolean | number }
export interface AssetDetail extends Asset {
  work_h?: number; parts_h?: number; books?: { cost_h: number }; books_list?: BookLine[]; books_flag?: string | null;
  by_year?: { year: string; jobs: number; work_h: number; parts_h: number; total_h: number }[];
  jobs_list: JobRow[]; schedules?: Pick<Schedule, 'title' | 'every_n' | 'every_unit' | 'next_due' | 'active'>[];
  documents?: Pick<Doc, 'title' | 'doc_type' | 'expires_on' | 'active'>[];
  history: { at: string; kind: 'ADDED' | 'MOVED' | 'STATUS'; from_location_type: string | null; from_place: string | null; to_location_type: string | null; to_place: string | null;
    from_status: string | null; to_status: string | null; job_id: number | null; job_number: string | null; note: string | null; user_name: string | null }[];
  can: { report: boolean; move: boolean; status: boolean; edit: boolean; label: boolean };
}
export interface RegisterAsset extends Asset { books: { count: number; codes: string[]; cost_h: number; accumulated_h: number; book_value_h: number; monthly_h: number }; books_flag: string | null }
export interface Register {
  totals: { book_value_h: number; cost_h: number; accumulated_h: number; maintenance_h: number; not_in_books: number; mismatched: number };
  assets: RegisterAsset[]; books_only: { id: number; code: string; name: string; location: string; branch_name: string | null; cost_h: number; accumulated_h: number; book_value_h: number }[];
}
export interface Label { id: number; code: string | null; name: string; tag: string | null; place: string | null; url: string; qr: string }

// ── small rules ──
// "Every 3 months": the phrase to translate and its number.
export function every(s: { every_n: number; every_unit: string }): [string, { n: number }] {
  const unit = ({ DAY: 'day', WEEK: 'week', MONTH: 'month' } as Record<string, string>)[s.every_unit] ?? 'month';
  return s.every_n === 1 ? [`Every ${unit}`, { n: 1 }] : [`Every {n} ${unit}s`, { n: s.every_n }];
}
export const makeModel = (a: { brand: string | null; model: string | null }) => [a.brand, a.model].filter(Boolean).join(' ');
export const assetSub = (a: Pick<Asset, 'brand' | 'model' | 'tag'>) => [makeModel(a), a.tag].filter(Boolean).join(' · ');
export const isOn = (v: number | boolean | null | undefined) => !!v;
// Where a thing is kept: a branch's name is data; the warehouse, factory and head office are words to translate.
export const placeWord = (type: string | null, branchName: string | null): { data?: string; phrase?: string } =>
  (!type ? {} : type === 'BRANCH' ? { data: branchName ?? '' } : { phrase: ({ BRANCH: 'Branch', WAREHOUSE: 'Warehouse', FACTORY: 'Factory', COMPANY: 'Company / head office' } as Record<string, string>)[type] ?? type });

export const placeKey = (a: Pick<Asset, 'location_type' | 'branch_id'>) => `${a.location_type}:${a.branch_id ?? ''}`;
// The "Where" choices: each place that has something, once, by name.
export function places(list: Asset[]): [string, string][] {
  return [...new Map(list.map((a) => [placeKey(a), a.place ?? ''])).entries()].sort((x, y) => String(x[1]).localeCompare(String(y[1])));
}
// The register's filters, as on the website (status LIVE = not retired; WARRANTY = warranty ending, not retired).
export function assetMatch(a: Asset, f: { q: string; type: string; place: string; status: string }): boolean {
  const q = f.q.trim().toLowerCase();
  return (!q || [a.code, a.name, a.tag, a.brand, a.model].some((x) => String(x ?? '').toLowerCase().includes(q)))
    && (!f.type || a.kind === f.type || a.category === f.type)
    && (!f.place || placeKey(a) === f.place)
    && (f.status === '' || (f.status === 'LIVE' ? a.status !== 'RETIRED' : f.status === 'WARRANTY' ? a.status !== 'RETIRED' && a.warranty_state === 'ENDING' : a.status === f.status));
}
export function assetCounts(list: Asset[]) {
  const n = (s: string) => list.filter((a) => a.status === s).length;
  return { working: n('IN_SERVICE'), down: n('OUT_OF_ORDER'), repair: n('UNDER_REPAIR'), ending: list.filter((a) => a.status !== 'RETIRED' && a.warranty_state === 'ENDING').length };
}
export function registerRows(r: Register, show: string) {
  return r.assets.filter((a) => (show === 'gaps' ? !!a.books_flag : show === 'retired' ? a.status === 'RETIRED' : a.status !== 'RETIRED'));
}
// Maintenance as a share of what it was bought for (whole per cent), or null when there is no cost in the books.
export const shareOfCost = (maint: number, bought: number) => (bought ? Math.round((maint / bought) * 100) : null);

// The schedule / document form: website field names, empty strings where nothing is chosen.
export const scheduleValues = (s: Schedule | null, today: string): Record<string, string> => ({
  title: s?.title ?? '', category: s?.category ?? 'VEHICLE', priority: s?.priority ?? 'NORMAL', location_type: s?.location_type ?? 'BRANCH',
  branch_id: s?.branch_id ? String(s.branch_id) : '', asset_id: s?.asset_id ? String(s.asset_id) : '', every_n: String(s?.every_n ?? 3), every_unit: s?.every_unit ?? 'MONTH',
  next_due: s?.next_due ?? today, lead_days: String(s?.lead_days ?? 7), tech_id: s?.tech_id ? String(s.tech_id) : '', contractor_id: s?.contractor_id ? String(s.contractor_id) : '',
  details: s?.details ?? '', ...(s ? { active: isOn(s.active) ? '1' : '' } : {}),
});
// What is sent: the status becomes true / false, as the website sends it.
export function withActive(v: Record<string, string>, editing: boolean): Record<string, string | boolean> {
  return editing ? { ...v, active: !!v.active } : { ...v };
}

// ── links from the website's addresses to the native screens ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function maintRoute(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  const sup = role === 'MAINT_SUPERVISOR';
  const books = role === 'ACCOUNTANT' || role === 'CFO' || role === 'ADMIN';
  let m: RegExpMatchArray | null;
  if ((m = path.match(/^#\/maintenance\/(\d+)$/))) return { pathname: '/maint/[id]', params: { id: m[1] } };
  if ((m = path.match(/^#\/assets\/(\d+)$/))) return { pathname: '/maint/asset/[id]', params: { id: m[1] } };
  if (path === '#/maintenance/new') return { pathname: '/maint/new', params: query };
  if (path === '#/maintenance' && role !== 'ADMIN') return { pathname: '/maint', params: query };
  if (path === '#/jobs' && sup) return { pathname: '/maint/jobs', params: query };
  if (path === '#/assets' && sup) return { pathname: '/maint/assets', params: query };
  if (path === '#/asset-labels' && sup) return { pathname: '/maint/labels', params: query };
  if (sup && path === '#/schedules') return { pathname: '/maint/schedules' };
  if (sup && path === '#/technicians') return { pathname: '/maint/technicians' };
  if ((sup || role === 'ACCOUNTANT' || role === 'CFO') && path === '#/documents') return { pathname: '/maint/documents', params: query };
  if ((sup || role === 'CFO') && path === '#/maint-costs') return { pathname: '/maint/costs', params: query };
  if (role === 'ACCOUNTANT' && path === '#/maint-bills') return { pathname: '/maint/bills', params: query };
  if (books && path === '#/asset-register') return { pathname: '/maint/register', params: query };
  return null;
}

// The QR label sheet as a page of its own (the pictures come from the server as data: SVG).
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
export function labelsHtml(list: Label[], maintenanceWord: string): string {
  const css = 'body{margin:0;padding:12px;font:13px -apple-system,system-ui,Roboto,sans-serif;color:#1f1a17}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:8px}'
    + '.l{display:flex;gap:10px;align-items:center;border:1px dashed #bbb;border-radius:8px;padding:8px;break-inside:avoid}.l img{width:96px;height:96px}.c{font-weight:700;font-size:15px}.p{color:#666}.co{margin-top:4px;font-size:11px;color:#b0102a}';
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><div class="g">`
    + list.map((l) => `<div class="l"><img src="${esc(l.qr)}" alt=""><div><div class="c">${esc(l.code ?? '')}</div><div>${esc(l.name)}</div><div class="p">${esc([l.place, l.tag].filter(Boolean).join(' · '))}</div><div class="co">SpicyMeal · ${esc(maintenanceWord)}</div></div></div>`).join('')
    + '</div></body></html>';
}

// ── A scanned label for everyone below the supervisor (the website's AssetScan) ──
// The supervisor, technicians, accounts, the CFO and the administrator get the full equipment page; everyone else
// (a branch, a driver, the warehouse or factory manager, an employee's own login…) a simple page to report a problem.
export const FULL_ASSET_ROLES = ['MAINT_SUPERVISOR', 'TECHNICIAN', 'ACCOUNTANT', 'CFO', 'ADMIN'];
export const fullAssetPage = (role: string | undefined): boolean => !!role && FULL_ASSET_ROLES.includes(role);
export interface ScanRequest { id: number; number: string; title: string; status: string; requested_at: string; done_at: string | null; mine: boolean }
export interface ScanView {
  id: number; code: string | null; name: string; kind: string; type_label: string | null; tag: string | null; brand: string | null; model: string | null;
  status: string; location_type: string; branch_name: string | null; can_report: boolean; requests: ScanRequest[];
}
const STILL_OPEN = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'DONE'];
/** The reports still being worked on (the rest listed are the person's own recent ones). */
export const openReports = (v: ScanView) => v.requests.filter((r) => STILL_OPEN.includes(r.status));
/** A report needs words or a voice note. */
export const canReport = (title: string, hasVoice: boolean) => hasVoice || title.trim().length > 0;
/** 75 → "1:15" */
export const mmss = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
export const VOICE_MAX_S = 120;
