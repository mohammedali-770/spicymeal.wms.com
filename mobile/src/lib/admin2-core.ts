// Administration, part 2: teams and WhatsApp (the website's public/comms.js, administrator only), and for accounts and
// the CFO the change log and Company & Suppliers (public/finance.js). Pure functions only, so they can be tested.
import type { NativeRoute } from './orders-core';

// ── links ──
export function admin2Route(href: string, role: string | undefined): NativeRoute | null {
  const [path, q = ''] = href.split('?');
  const params: Record<string, string> = {};
  for (const [k, v] of new URLSearchParams(q)) params[k] = v;
  if (role === 'ADMIN') {
    if (path === '#/teams') return { pathname: '/admin/teams', params: {} };
    if (path === '#/whatsapp') return { pathname: '/admin/whatsapp', params: {} };
    if (path === '#/applications') return { pathname: '/admin/applications', params: {} };
  }
  if (role === 'ACCOUNTANT' || role === 'CFO') {
    if (path === '#/audit') return { pathname: '/office/audit', params: Object.fromEntries(Object.entries(params).filter(([k]) => ['from', 'to', 'action', 'user_id', 'q'].includes(k))) };
    if (path === '#/settings') return { pathname: '/office/company', params: {} };
  }
  return null;
}

// ── teams (GET /api/teams) ──
export interface Team { id: number; name: string; note: string | null; active: boolean; members: { user_id: number; name: string }[] }
export interface TeamPerson { id: number; name: string; role: string; job: string; branch_name?: string | null }
export interface TeamsPage { teams: Team[]; people: TeamPerson[] }
export interface TeamForm { name: string; note: string; active: boolean; members: number[] }
export const teamForm = (t: Team | null): TeamForm => ({ name: t?.name ?? '', note: t?.note ?? '', active: t ? t.active : true, members: t ? t.members.map((m) => m.user_id) : [] });
export const teamBody = (f: TeamForm) => ({ name: f.name.trim(), note: f.note.trim(), members: [...new Set(f.members)], active: f.active });
export const personFind = (p: TeamPerson, q: string) => !q.trim() || `${p.name} ${p.job} ${p.branch_name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase());

// ── WhatsApp (GET /api/whatsapp) ──
export interface WaSettings { enabled: boolean; template: string; lang: string; digest_hour: string }
export interface WaStatus {
  settings: WaSettings; keys: { token: boolean; phone_id: boolean; app_secret: boolean; verify_token: boolean }; ready: boolean;
  stats: Record<string, number>; people: { name: string; phone: string }[];
  recent: { id: number; status: string; last_error: string | null; delivery: string | null; created_at: string; phone: string; name: string }[];
}
export const WA_KEYS: [keyof WaStatus['keys'], string, string][] = [['token', 'WHATSAPP_TOKEN', 'access token from Meta'], ['phone_id', 'WHATSAPP_PHONE_NUMBER_ID', 'the number messages are sent from'],
  ['app_secret', 'WHATSAPP_APP_SECRET', 'lets the system trust replies'], ['verify_token', 'WHATSAPP_VERIFY_TOKEN', 'a password you choose for the reply address']];
export const WA_LANGS: [string, string][] = [['ar', 'Arabic'], ['en', 'English'], ['en_US', 'English (US)']];
export const WA_HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);
export const WA_STAT: [string, string][] = [['SENT', 'Sent'], ['QUEUED', 'Waiting to go'], ['FAILED', 'Could not send'], ['SKIPPED', 'Too old, not sent']];
export const WA_SENT: Record<string, [string, 'ok' | 'warn' | 'bad' | 'plain']> = { SENT: ['Sent', 'ok'], QUEUED: ['Waiting', 'warn'], FAILED: ['Failed', 'bad'], SKIPPED: ['Not sent', 'plain'] };
export const WA_DELIVERY: Record<string, string> = { sent: 'Sent', delivered: 'Delivered to the phone', read: 'Read', failed: 'Failed' };
export const waBody = (s: WaSettings) => ({ enabled: s.enabled, template: s.template.trim(), lang: s.lang, digest_hour: s.digest_hour });

// ── change log (GET /api/finance/audit) ──
export interface AuditEntry { id: number; at: string; action: string; entity: string; entity_id: number | null; summary: string; details: string | null; user_name: string | null; user_role: string | null }
export interface AuditPage { from: string; to: string; entries: AuditEntry[]; actions: string[]; users: { id: number; name: string }[] }
export const ACTION_NAME: Record<string, string> = {
  DRIVER_PAY_ADJUST: 'Driver pay added or taken off',
  DRIVER_PAY_APPROVED: 'Driver pay approved',
  DRIVER_PAY_DRIVER: 'Driver and rate saved',
  DRIVER_PAY_NAME: 'Driver name from the till decided',
  DRIVER_PAY_REOPENED: 'Driver pay opened again',
  ALLOCATION_RESET: 'Cost-center split reset',
  ALLOCATION_SET: 'Cost-center split changed',
  ALLOCATION_TEMPLATE_SET: 'Standing cost-center split changed',
  AMOUNT_ADJUSTED: 'Amount adjusted',
  APP_HIDDEN: 'Application hidden',
  APP_SHOWN: 'Application shown',
  ASSET_ADDED: 'Fixed asset added',
  ASSET_CANCELLED: 'Fixed asset cancelled',
  ASSET_DISPOSED: 'Fixed asset sold or disposed of',
  ASSET_UPDATED: 'Fixed asset changed',
  B2B_LEAD: 'Company lead saved',
  B2B_LEAD_LOST: 'Company lead lost',
  B2B_LEAD_WON: 'Company lead won',
  B2B_QUOTE: 'Quote made',
  B2B_QUOTE_APPROVED: 'Quote price approved',
  B2B_QUOTE_REJECTED: 'Quote price rejected',
  B2B_QUOTE_SENT: 'Quote given to the company',
  B2B_QUOTE_INVOICED: 'Quote invoiced',
  BANK_ACCOUNT_ADDED: 'Bank account added',
  BANK_ACCOUNT_UPDATED: 'Bank account changed',
  BANK_LINE_ADDED: 'Bank line added',
  BANK_LINE_BOOKED: 'Bank line booked',
  BANK_LINE_BROUGHT_BACK: 'Bank line brought back',
  BANK_LINE_MATCHED: 'Bank line matched',
  BANK_LINE_SET_ASIDE: 'Bank line set aside',
  BANK_LINE_UNBOOKED: 'Bank line booking undone',
  BANK_LINE_VOIDED: 'Bank line voided',
  BANK_MATCH_UNDONE: 'Bank match undone',
  BANK_MONTH_CLOSED: 'Bank month closed',
  BANK_MONTH_REOPENED: 'Bank month reopened',
  BANK_RULE: 'Bank rule changed',
  BANK_STATEMENT_IMPORTED: 'Bank statement imported',
  BRANCH_ADDED: 'Branch added',
  BRANCH_CHANGED: 'Branch changed',
  BRANCH_COUNT: 'Branch stock count',
  BRANCH_RECEIVED: 'Order received by the branch',
  BRANCH_RETURN: 'Return from a branch',
  BRANCH_TRANSFER: 'Transfer between branches',
  BRANCH_WASTE: 'Branch waste',
  BUDGET_SET: 'Budget set',
  CATEGORY_ADDED: 'Expense category added',
  CATEGORY_CHANGED: 'Expense category changed',
  CHANGE_APPROVED: 'Change approved',
  CHANGE_REJECTED: 'Change rejected',
  CHANGE_REQUESTED: 'Change requested',
  CHANGE_WITHDRAWN: 'Change request withdrawn',
  COMPANY_UPDATED: 'Company details changed',
  COST_CENTERS_IMPORTED: 'Cost centers imported',
  COST_CENTER_CHANGED: 'Cost center changed',
  COST_CHANGED: 'Item costs changed',
  CUSTOMER_CREATED: 'Customer added',
  CUSTOMER_CREDIT: 'Credit note issued',
  CUSTOMER_INVOICE: 'Customer invoice issued',
  CUSTOMER_INVOICE_CANCELLED: 'Customer invoice cancelled',
  CUSTOMER_RECEIPT: 'Money received from a customer',
  CUSTOMER_REFUND: 'Money paid back to a customer', CUSTOMER_REFUND_CANCELLED: 'Customer refund cancelled', CUSTOMER_RECEIPT_CANCELLED: 'Customer receipt cancelled',
  CUSTOMER_UPDATED: 'Customer changed',
  DOCUMENT_ADDED: 'Document attached',
  DOCUMENT_REMOVED: 'Document removed',
  DRIVER_ADDED: 'Driver added',
  DRIVER_UPDATED: 'Driver changed',
  DUE_PAYMENT_ADDED: 'Due payment added',
  DUE_PAYMENT_CANCELLED: 'Due payment cancelled',
  DUE_PAYMENT_CHANGED: 'Due payment changed',
  DUE_PAYMENT_PAID: 'Due payment paid',
  DUE_PAYMENT_CONFIRMED: 'Due payment confirmed',
  DUE_PAYMENT_UNCONFIRMED: 'Due payment waits for the CFO again',
  DUE_PAYMENT_RESTORED: 'Due payment restored',
  DUE_PAYMENT_REVERSED: 'Due payment reversed',
  DUPLICATE_OVERRIDDEN: 'Invoice number recorded again',
  GL_ACCOUNT_CREATED: 'Account added to the chart',
  GL_ACCOUNT_UPDATED: 'Account in the chart changed',
  GL_EXPORTED: 'Books exported',
  GL_MAPPING: 'Books account link changed',
  GL_SETTING: 'Books setting changed',
  INVOICE_CHANGED: 'Invoice changed',
  INVOICE_MATCHED: 'Invoice checked',
  INVOICE_RECORDED: 'Invoice recorded',
  INVOICE_REMOVED: 'Invoice removed',
  INVOICE_UNMATCHED: 'Invoice check undone',
  ITEM_ADDED: 'Item added',
  ITEM_CHANGED: 'Item changed',
  ITEM_UNIT: 'Item unit changed',
  JOURNAL_CREATED: 'Journal written',
  JOURNAL_POSTED: 'Journal posted',
  JOURNAL_RETURNED: 'Journal returned',
  JOURNAL_REVERSED: 'Journal reversed',
  JOURNAL_WITHDRAWN: 'Journal withdrawn',
  MAINT_ASSET_ADDED: 'Maintenance asset added',
  MAINT_ASSET_UPDATED: 'Maintenance asset changed',
  MAINT_ASSIGNED: 'Maintenance job assigned',
  MAINT_BILL_CHECKED: 'Maintenance bill checked',
  MAINT_BILL_UNCHECKED: 'Maintenance bill check undone',
  MAINT_CANCELLED: 'Maintenance job cancelled',
  MAINT_CLOSED: 'Maintenance job closed',
  MAINT_COST: 'Maintenance cost entered', MAINT_PAID_HOW: 'How a maintenance cost was paid', PETTY_RECOUNTED: 'Petty cash count worked out again', CASH_CLOSING_CHANGED: 'Changed till closing accepted',
  MAINT_DOC_ADDED: 'Maintenance document added',
  MAINT_DOC_RENEWED: 'Maintenance document renewed',
  MAINT_DOC_UPDATED: 'Maintenance document changed',
  MAINT_DONE: 'Maintenance work done',
  MAINT_REJECTED: 'Maintenance request rejected',
  MAINT_REQUESTED: 'Maintenance requested',
  MAINT_SCHEDULED: 'Mandatory maintenance job raised',
  MAINT_SCHEDULE_ADDED: 'Maintenance schedule added',
  MAINT_SCHEDULE_UPDATED: 'Maintenance schedule changed',
  MAINT_SENT_BACK: 'Maintenance job sent back',
  MAINT_STARTED: 'Maintenance work started',
  MAINT_UPDATED: 'Maintenance job changed',
  ORDER_ACCEPTED: 'Order accepted',
  ORDER_REJECTED: 'Order rejected',
  ORDER_REVISED: 'Accepted order changed',
  PAYMENT_APPROVED: 'Payment approved',
  PAYMENT_CANCELLED: 'Payment request withdrawn',
  PAYMENT_OWNER_APPROVED: 'Payment approved by the administrator',
  PAYMENT_PAID: 'Payment made',
  PAYMENT_REJECTED: 'Payment returned to accounts',
  PAYMENT_REQUESTED: 'Payment requested',
  PERIOD_LOCKED: 'Month closed',
  PERIOD_UNLOCKED: 'Month reopened',
  PERIOD_REOPEN_ASKED: 'CFO asked to reopen a month',
  PERIOD_REOPEN_REFUSED: 'Reopening a month refused',
  PERIOD_REOPEN_WITHDRAWN: 'Request to reopen a month withdrawn',
  RECEIVED_WITHOUT_PO: 'Goods received without a purchase order',
  PETTY_BOX_CREATED: 'Petty cash box added',
  PETTY_BOX_UPDATED: 'Petty cash box changed',
  PETTY_CANCELLED: 'Petty cash entry cancelled',
  PETTY_POSTED: 'Petty cash entry posted',
  PETTY_RETURNED: 'Petty cash entry returned',
  PETTY_SENT: 'Petty cash entry sent to accounts',
  PO_APPROVED: 'Purchase order approved',
  PO_CANCELLED: 'Purchase order cancelled',
  PO_CLOSED: 'Purchase order closed',
  PO_PLACED: 'Purchase order raised',
  PO_RECEIVED: 'Purchase order received',
  PO_REJECTED: 'Purchase order rejected',
  PO_SENT: 'Purchase order sent to the supplier',
  PRICE_ON_PURPOSE: 'Price difference marked as on purpose',
  PRICE_ON_PURPOSE_ENDED: 'Price difference looked at again',
  PRICE_ITEM_MATCHED: 'Delivery app item matched to the till',
  PRICE_PLACE_ADDED: 'Delivery app added to the price check',
  PRICE_PLACE_CHANGED: 'Delivery app changed in the price check',
  PRICE_LIST_SAVED: 'Delivery app price list saved',
  PRICE_TYPED: 'Delivery app price typed',
  PRODUCTION: 'Production recorded',
  RECEIPT_PRICED: 'Delivery prices changed',
  RECIPE_CHANGED: 'Recipe changed', MENU_RECIPE_CHANGED: 'Menu recipe changed',
  RECURRING_ADDED: 'Recurring payment added',
  RECURRING_APPROVED: 'Recurring payment approved',
  RECURRING_CHANGED: 'Recurring payment changed',
  RECURRING_OFF: 'Recurring payment switched off',
  RECURRING_ON: 'Recurring payment switched on',
  REORDER_LEVEL: 'Reorder level changed',
  SETTINGS_CHANGED: 'Settings changed',
  STOCK_COUNT: 'Stock count',
  SUPPLIER_ADDED: 'Supplier added', SUPPLIERS_IMPORTED: 'Suppliers uploaded from a file', OPENING_DATE: 'Opening balance date set', OPENING_IMPORTED: 'Opening balances uploaded', OPENING_ADDED: 'Opening invoice added', OPENING_CHANGED: 'Opening invoice changed', OPENING_REMOVED: 'Opening invoice removed',
  SUPPLIER_RECEIPT: 'Delivery received',
  SUPPLIER_RETURN: 'Return to supplier',
  SUPPLIER_UPDATED: 'Supplier changed',
  TASK_CANCELLED: 'Driver task cancelled',
  TASK_CREATED: 'Driver task assigned',
  TEAM_ADDED: 'Team added',
  TEAM_CHANGED: 'Team changed',
  TECHNICIAN_ADDED: 'Technician added',
  TECHNICIAN_UPDATED: 'Technician changed',
  USER_ADDED: 'User added',
  USER_CHANGED: 'User changed',
  USER_PASSWORD_RESET: 'Temporary password issued',
  VAT_CANCELLED: 'VAT return cancelled',
  VAT_FILED: 'VAT return filed',
  VAT_PAID: 'VAT paid',
  VAT_SETTING: 'VAT return period changed',
  WHATSAPP_SETTINGS: 'WhatsApp settings changed',
  HANDBOOK_SENT: 'Handbook page sent to be published',
  HANDBOOK_PUBLISHED: 'Handbook page published',
  HANDBOOK_RETURNED: 'Handbook page sent back',
  HANDBOOK_DRAFT_REMOVED: 'Handbook draft removed',
  HANDBOOK_TAKEN_OUT: 'Handbook page taken out',
  HANDBOOK_PUT_BACK: 'Handbook page put back',
  WRITE_OFF: 'Write-off',
};
// A known action's name, or the code made readable (to show as it is)
export const actionName = (a: string): { known: boolean; text: string } =>
  (ACTION_NAME[a] ? { known: true, text: ACTION_NAME[a] } : { known: false, text: a.toLowerCase().replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) });
// The old → new values kept with a change (for example a supplier's IBAN), under the one-line summary
export function changeLines(details: string | null): { label: string; from: string; to: string }[] {
  let d: { changes?: { field: string; label?: string; from: unknown; to: unknown }[] } | null = null;
  try { d = JSON.parse(details || 'null'); } catch { return []; }
  const val = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : Array.isArray(v) ? (v.map((a) => (a && typeof a === 'object' ? [(a as { bank?: string }).bank, (a as { iban?: string }).iban].filter(Boolean).join(' ') : String(a))).join('; ') || '—') : String(v));
  return (d?.changes ?? []).map((c) => ({ label: c.label || c.field, from: val(c.from), to: val(c.to) }));
}
// Which native screen a change opens, when there is one
export function auditLink(a: Pick<AuditEntry, 'entity' | 'entity_id'>): string | null {
  if (!a.entity_id) return null;
  if (a.entity === 'order') return `#/orders/${a.entity_id}`;
  if (a.entity === 'payment_request') return `#/requests/${a.entity_id}`;
  if (a.entity === 'supplier_receipt') return `#/invoices/${a.entity_id}`;
  return null;
}
export const auditQuery = (f: { from: string; to: string; action: string; user_id: string; q: string }) =>
  new URLSearchParams(Object.entries(f).filter(([, v]) => v !== '')).toString();

// ── Company & Suppliers (GET /api/finance/company, /api/finance/suppliers) ──
export const COMPANY_FIELDS: [string, string][] = [['company_name', 'Company name'], ['company_name_ar', 'Company name (Arabic)'], ['cr_number', 'CR number'], ['vat_number', 'VAT number'],
  ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address']];
export interface Company { company_name?: string; company_name_ar?: string; cr_number?: string; vat_number?: string; phone?: string; email?: string; address?: string; vat_rate_bp: number; bank_accounts: { bank: string; iban: string | null }[] }
export interface SupplierRow {
  id: number; supplier_name: string; contact_name: string | null; phone: string | null; email: string | null; vat_number: string | null; cr_number: string | null;
  bank_name: string | null; iban: string | null; payment_terms_days: number | null; payment_terms_day?: number | null; address: string | null; active: number; receipts: number;
}
export interface CompanyForm { fields: Record<string, string>; vat: string; banks: { bank: string; iban: string }[] }
export function companyForm(c: Company): CompanyForm {
  return { fields: Object.fromEntries(COMPANY_FIELDS.map(([k]) => [k, String((c as unknown as Record<string, unknown>)[k] ?? '')])), vat: String(c.vat_rate_bp / 100),
    banks: (c.bank_accounts ?? []).map((a) => ({ bank: a.bank ?? '', iban: a.iban ?? '' })) };
}
// The body the website sends: the VAT rate as a percentage (the server keeps basis points); empty bank rows left out
export const companyBody = (f: CompanyForm) => ({ ...f.fields, vat_rate_bp: f.vat.trim(), bank_accounts: f.banks.filter((a) => a.bank.trim() || a.iban.trim()).map((a) => ({ bank: a.bank.trim(), iban: a.iban.trim() })) });
export function supplierBody(v: Record<string, string>, isNew: boolean) {
  const keys = ['supplier_name', 'contact_name', 'phone', 'email', 'vat_number', 'cr_number', 'bank_name', 'iban', 'address'];
  const o: Record<string, unknown> = Object.fromEntries(keys.map((k) => [k, (v[k] ?? '').trim()]));
  for (const k of ['payment_terms_days', 'payment_terms_day']) o[k] = (v[k] ?? '').trim() || null;
  if (!isNew) o.active = v.active === '1';
  return o;
}
