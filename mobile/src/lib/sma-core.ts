// Spicy Meal App, native (the website's #/sma screens: the admin console of the customer ordering app, inside the ERP).
// Administrator only. The server reads the app's own database; changes are the app's own actions, made by the server as
// the app's "ERP" account, so the app's rules decide what is allowed. Pure functions only, so node can test them.
import type { NativeRoute } from './orders-core';

export const SMA_SEE = ['ADMIN'];
export type SmaTab = 'overview' | 'orders' | 'menu' | 'pos' | 'branches' | 'report' | 'coupons' | 'comps' | 'banners' | 'push' | 'loyalty' | 'staff' | 'health' | 'settings' | 'payment' | 'messages' | 'legal';
export const SMA_TABS: [SmaTab, string][] = [['overview', 'Overview'], ['orders', 'Orders'], ['menu', 'Menu'], ['pos', 'POS link'], ['branches', 'Branches'],
  ['report', 'Sales report'], ['coupons', 'Promo codes'], ['comps', 'Comped customers'], ['banners', 'Banners'], ['push', 'Notifications'], ['loyalty', 'Loyalty'], ['staff', 'Staff'], ['health', 'Health'], ['settings', 'Settings'], ['payment', 'Card payment'], ['messages', 'Messages'], ['legal', 'Legal pages']];
const PAGE_TAB: Record<string, SmaTab> = { '#/sma': 'overview', '#/sma-orders': 'orders', '#/sma-menu': 'menu', '#/sma-pos': 'pos', '#/sma-branches': 'branches', '#/sma-map': 'branches', // the map is drawn on the website; the phone opens the branches
  '#/sma-reports': 'report', '#/sma-coupons': 'coupons', '#/sma-comps': 'comps', '#/sma-banners': 'banners', '#/sma-push': 'push', '#/sma-loyalty': 'loyalty', '#/sma-staff': 'staff', '#/sma-health': 'health', '#/sma-settings': 'settings', '#/sma-payment': 'payment', '#/sma-messages': 'messages', '#/sma-legal': 'legal' };

export const SMA_STATUS: Record<string, string> = { received: 'Received', preparing: 'Preparing', ready: 'Ready', out_for_delivery: 'Out for delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
export const SMA_TONE: Record<string, 'info' | 'warn' | 'ok' | 'bad'> = { received: 'info', preparing: 'warn', ready: 'warn', out_for_delivery: 'info', delivered: 'ok', cancelled: 'bad' };
export const SMA_TYPE: Record<string, string> = { delivery: 'Delivery', pickup: 'Pickup' };
export const SMA_PAY: Record<string, string> = { cash: 'Cash', card: 'Card (online)', other: 'Other' };
export const SMA_NEXT: Record<string, string[]> = { received: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'], ready: ['out_for_delivery', 'delivered', 'cancelled'], out_for_delivery: ['delivered', 'cancelled'] };
export const SMA_MINUTES: [string, string][] = [['30', '30 minutes'], ['60', '1 hour'], ['180', '3 hours'], ['360', '6 hours'], ['720', '12 hours']];
export const SMA_DELIVERY_REASONS: [string, string][] = [['no_driver', 'No driver'], ['weather', 'Weather'], ['kitchen_overload', 'Kitchen too busy'], ['area_incident', 'Incident in the area'], ['other', 'Other']];

// Website links that open these screens natively, keeping their filters.
export function smaRoute(href: string, role: string | undefined): NativeRoute | null {
  if (!SMA_SEE.includes(role ?? '')) return null;
  const [path, q = ''] = href.split('?');
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  const m = /^#\/sma-orders\/([0-9a-f-]{36})$/i.exec(path);
  if (m) return { pathname: '/sma/order/[id]', params: { id: m[1] } };
  const tab = PAGE_TAB[path];
  return tab ? { pathname: '/sma', params: { ...params, tab } } : null;
}

// ── shapes (GET /api/sma/*) ──
export type SmaPosKind = 'branch' | 'category' | 'product' | 'modifier_group' | 'modifier';
export const SMA_POS_KINDS: [SmaPosKind, string][] = [['branch', 'Branches'], ['category', 'Categories'], ['product', 'Items'], ['modifier_group', 'Add-on groups'], ['modifier', 'Add-ons']];
export interface SmaPosRow extends SmaName { id: string; is_active: boolean; current: string | null; current_name: string | null; current_missing: boolean }
export interface SmaPos { settings: { enabled: boolean; base_url: string; client_id: string; keys: { api_token: boolean; webhook_secret: boolean } };
  last_pull_at: string | null; ready: { keys: boolean; branch: boolean; items: boolean }; kinds: Record<SmaPosKind, { rows: SmaPosRow[] }> }
/** How many records of a kind are matched to the POS, and the ones still to match (shown ones first). */
export function posProgress(rows: SmaPosRow[]): { done: number; total: number; todo: SmaPosRow[] } {
  const todo = rows.filter((r) => !r.current).sort((a, b) => Number(b.is_active) - Number(a.is_active));
  return { done: rows.length - todo.length, total: rows.length, todo };
}
export interface SmaName { name_en?: string | null; name_ar?: string | null }
export interface SmaTotals { orders: number; cancelled: number; subtotal: number; delivery_fee: number; discount: number; loyalty_discount: number; comp_discount: number; vat: number; total: number; average: number }
export interface SmaGroup extends SmaName, SmaTotals { key: string }
export interface SmaOverview { date: string; today: string; totals: SmaTotals; open_now: Record<string, number>; by_branch: SmaGroup[]; by_type: SmaGroup[]; by_payment: SmaGroup[]; hours: { hour: number; orders: number; total: number }[] }
export interface SmaReport { from: string; to: string; totals: SmaTotals; by_branch: SmaGroup[]; by_type: SmaGroup[]; by_payment: SmaGroup[]; by_day: SmaGroup[]; best_sellers?: SmaBestSeller[] }
export interface SmaBestSeller extends SmaName { key: string; quantity: number; total: number; orders: number }
export interface SmaBranchName extends SmaName { id: string }
export interface SmaOrderRow { id: string; order_number: string | null; customer_name: string | null; customer_phone: string | null; branch_name_en: string | null; branch_name_ar: string | null;
  status: string; order_type: string; total: number; payment_status: string; payment_method: string | null; created_at: string; is_comped: boolean; lazywait_sync_state?: string | null; sync_status?: string | null }
export interface SmaOrders { orders: SmaOrderRow[]; total: number; page: number; page_size: number; branches: SmaBranchName[] }
export interface SmaOrder extends SmaOrderRow { address_snapshot?: { label?: string; street?: string; district?: string; city?: string; landmark?: string } | null; notes?: string | null;
  paid_at?: string | null; refund_state?: string | null; lazywait_order_number?: string | null; sync_last_error?: string | null; coupon_code?: string | null;
  loyalty_points_earned?: number | null; loyalty_points_redeemed?: number | null; subtotal: number; delivery_fee: number; discount_amount: number; loyalty_discount_amount: number; comp_discount_amount: number; vat_amount: number }
export interface SmaItem { id: string; name_en: string; name_ar: string | null; variant_name_en: string | null; variant_name_ar: string | null; unit_price: number; quantity: number; line_total: number; note: string | null }
export interface SmaVariant extends SmaName { id: string; price: number; is_active: boolean }
export interface SmaProduct extends SmaName { id: string; category_id: string; price: number; calories: number | null; is_active: boolean; earns_loyalty_points: boolean; variants: SmaVariant[]; group_ids: string[] }
export interface SmaMenu { categories: (SmaName & { id: string; is_active: boolean })[]; products: SmaProduct[]; groups: (SmaName & { id: string })[] }
export interface SmaBranch extends SmaName { id: string; address_en: string | null; address_ar: string | null; phone: string | null; is_active: boolean; delivery_enabled: boolean; pickup_enabled: boolean;
  delivery_temporarily_closed: boolean; delivery_closed_until: string | null; delivery_fee: number | null; min_delivery_order: number | null; estimated_delivery_minutes: number | null }
export interface SmaCoupon { id: string; code: string; type: string; value: number; is_active: boolean; min_order_amount: number | null; max_discount_amount: number | null; starts_at: string | null; ends_at: string | null; usage_limit: number | null; usage_count: number }
export interface SmaComp { id: string; profile_id: string | null; full_name: string; phone: string; is_active: boolean; note: string | null; added_at: string }
export interface SmaBanner { id: string; title_en: string | null; title_ar: string | null; image_url: string | null; is_active: boolean; starts_at: string | null; ends_at: string | null; action_type: string | null; action_value: string | null }

// ── words and numbers ──
const group = (s: string) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const smaN = (v: number | null | undefined) => group(String(Math.round(Number(v) || 0)));
export function smaSar(v: number | null | undefined): string {
  if (v == null) return '—';
  const n = Number(v) || 0;
  const [i, d] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}${group(i)}.${d}`;
}
/** The name in the person's language, falling back to English. */
export const smaName = (o: SmaName | null | undefined, lang: string) => (o ? (lang === 'ar' && o.name_ar) || o.name_en || '—' : '—');
export const smaBranch = (o: { branch_name_en?: string | null; branch_name_ar?: string | null }, lang: string) => (lang === 'ar' && o.branch_name_ar) || o.branch_name_en || '—';
/** A moment in Riyadh time, dd/mm/yyyy hh:mm, the way the website shows it. */
export function smaTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(Date.parse(iso) + 3 * 3600e3);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}
export const smaPaid = (o: { payment_method: string | null }) => (o.payment_method === 'cash' ? 'Cash' : 'Card (online)');
/** True when the order is stuck on its way to the POS, so the "send again" and "handled by hand" buttons show. */
export const posStuck = (o: { status: string; lazywait_sync_state?: string | null; sync_status?: string | null }) =>
  o.status !== 'cancelled' && (['failed', 'blocked', 'confirmation_required'].includes(o.lazywait_sync_state ?? '') || o.sync_status === 'failed');
export const couponOff = (c: { type: string; value: number }) => (c.type === 'percentage' ? `${smaN(c.value)}%` : `${smaSar(c.value)} SAR`);
export const smaWhen = (a: string | null, b: string | null) => `${a ? smaTime(a) : '…'} → ${b ? smaTime(b) : '…'}`;
/** The address the customer chose, on one line. */
export const addressLine = (a: SmaOrder['address_snapshot']) => (a ? [a.label, a.street, a.district, a.city, a.landmark].filter(Boolean).join(' · ') : '');
/** The menu's items in one category that match a search. */
export function menuItems(products: SmaProduct[], categoryId: string, q: string): SmaProduct[] {
  const w = q.trim().toLowerCase();
  return products.filter((p) => p.category_id === categoryId && (!w || `${p.name_en ?? ''} ${p.name_ar ?? ''}`.toLowerCase().includes(w)));
}
/** How a mobile number must look to comp a customer (the server checks the same). */
export const okPhone = (v: string) => /^\+?\d{9,15}$/.test(v.replace(/[\s-]/g, ''));

type SmaNamed = { name_en: string; name_ar: string } | null;
export interface SmaLoyalty {
  settings: { loyalty_enabled: boolean; points_per_riyal: number; discount_per_point: number; min_points_to_redeem: number; loyalty_pickup_only: boolean;
    loyalty_expiry_enabled: boolean; loyalty_expiry_next_run_on: string | null } | null;
  stats: { members: number; points: number } | null;
  campaigns: { id: string; name_en: string; name_ar: string; multiplier: number; starts_at: string | null; ends_at: string | null; is_active: boolean; branch: SmaNamed; product: SmaNamed; category: SmaNamed }[];
}
type SmaPerson = { id: string; full_name: string | null; email: string | null; role: string };
export interface SmaStaff {
  office: (SmaPerson & { phone_number: string | null; mfa_confirmed?: boolean; verified_factors?: number; erp: boolean })[];
  ops: (SmaPerson & { branch_id: string | null })[];
  branches: { id: string; name_en: string; name_ar: string }[];
}
export const SMA_ROLE: Record<string, string> = { admin: 'Administrator', accountant: 'Accountant', customer: 'Customer (no staff role)', branch_staff: 'Branch account', call_center: 'Call centre account' };
export interface SmaLegalPage { id: string; document_type: string; title_en: string; title_ar: string; version: string; effective_date: string | null; is_active: boolean; requires_acceptance: boolean }
export interface SmaMessageLink { enabled: boolean; config: Record<string, string | boolean>; secrets_set: Record<string, boolean>; status_error: string | null }
export interface SmaMessaging { whatsapp: SmaMessageLink; email: SmaMessageLink }
export interface SmaPayment {
  enabled: boolean; mode: 'test' | 'live'; card_payment_on: boolean; invoice_expiry_minutes: number; secrets_set: Record<string, boolean>;
}
export interface SmaSettings {
  settings: { online_payment_enabled: boolean; cash_payment_enabled: boolean; default_payment_method: string | null; payment_outage_mode_enabled: boolean;
    support_phone: string | null; support_whatsapp: string | null; support_email: string | null;
    support_phone_enabled: boolean; support_whatsapp_enabled: boolean; support_email_enabled: boolean;
    order_limit_open: number; order_limit_per_hour: number; vat_percentage: number };
  card_ready: boolean;
}
export interface SmaHealth {
  summary: { overall_state: string; critical_attention_count: number; warning_attention_count: number; attention: { code: string; subsystem: string; severity: string; count: number }[];
    systems: { id: string; state: string; critical: boolean }[] } | null;
  summary_error?: string | null;
  alerts: { id: string }[];
  alerts_error?: string | null;
  incidents: { id: string; rule_code: string; severity: string; status: string; order_number: string | null }[];
  deletions?: { id: string; requested_at: string; reason: string | null }[];
  deletions_error?: string | null;
  incidents_error?: string | null;
}
export const SMA_HEALTH_STATE: Record<string, string> = { healthy: 'Healthy', idle: 'Nothing waiting', degraded: 'Needs a look', failing: 'Failing', configuration_error: 'Set up wrongly',
  disabled: 'Switched off', not_configured: 'Not set up', not_monitored: 'Not watched', unavailable: 'Cannot tell' };
export const SMA_HEALTH_PART: Record<string, string> = { lazywait: 'Orders to the POS (LazyWait)', order_integrity: 'Order checks', order_flow: 'Order flow', account_deletion: 'Account deletion',
  payment: 'Card payments', push: 'Notifications', email: 'Email', otp: 'Sign-in codes', database_jobs: 'Scheduled jobs', branch_availability: 'Branch and item reopening' };
export const smaCode = (c: string) => c.replace(/_/g, ' ').toLowerCase().replace(/^./, (x) => x.toUpperCase());
export interface SmaPush { active_devices: number; offers_on: number; recent: { id: string; kind: 'broadcast' | 'test'; created_at: string; targeted: number; sent: number; failed: number; title_en: string | null; title_ar: string | null }[] }
