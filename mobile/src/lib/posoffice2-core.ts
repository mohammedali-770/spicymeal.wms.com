// The office side of the branch POS, part 2 (the website's #/pos tabs Tills, Cashiers, Add-ons, Discounts and ZATCA,
// public/pos.js): the iPads of each branch with their linking codes, the cashiers with their 4-digit PINs, what the
// tills offer on top of the menu, and the ZATCA e-invoice link (sandbox or simulation only). Pure functions only.

import type { PosBuyer } from './pos-core';
import type { TaxState } from './tax-core';

// ── tills (GET /api/pos/tills) ──
export interface PosTill { id: number; branch_name: string; letter: string; name: string; training: boolean | number; paired: boolean | number; paired_at: string | null;
  code_waiting: boolean | number; last_seen_at: string | null; active: boolean | number }
export interface PosTillsPage { terminals: PosTill[]; branches: { id: number; branch_name: string }[]; can: { manage: boolean } }
export interface PairCode { code: string; expires_at: string }
export const tillLink = (t: PosTill): [string, 'ok' | 'warn' | 'plain'] => (t.paired ? ['Linked', 'ok'] : t.code_waiting ? ['Code waiting', 'warn'] : ['Not linked', 'plain']);
export const tillBody = (v: Record<string, string>) => ({ branch_id: v.branch_id, letter: (v.letter ?? '').trim().toUpperCase(), name: (v.name ?? '').trim(), training: v.training === '1' ? '1' : '' });
export const letterProblem = (l: string) => (/^[A-Za-z]$/.test(l.trim()) ? null : 'The till letter is one letter, A to Z');

// ── cashiers (GET /api/pos/cashiers) ──
export interface PosCashierRow { id: number; branch_name: string; name: string; pin_set_at: string | null; active: boolean | number }
export interface PosCashiersPage { cashiers: PosCashierRow[]; branches: { id: number; branch_name: string }[]; can: { manage: boolean } }
export interface CashierPin { name: string; pin: string }

// ── add-ons (GET /api/pos/addons) ──
export interface PosAddonRow { id: number; name_en: string; name_ar: string | null; price_h: number; active: boolean | number }
export interface PosGroup { id: number; name_en: string; name_ar: string | null; min_pick: number; max_pick: number; active: boolean | number; addons: PosAddonRow[]; items: string[] }
export interface PosMenuItem { menu_item_id: string; name_en: string | null; name_ar: string | null; category_en: string | null }
export interface PosAddonsPage { groups: PosGroup[]; menu: PosMenuItem[]; can: { manage: boolean } }
export const nameOf = (x: { name_en?: string | null; name_ar?: string | null }, lang: string) => ((lang === 'ar' && x.name_ar ? x.name_ar : x.name_en || x.name_ar) ?? '');
// "Pick 1", "At least 1 · at most 3", "Optional"
export function pickRule(g: { min_pick: number; max_pick: number }): { phrase: string; vars: Record<string, number> }[] {
  if (g.min_pick && g.max_pick && g.min_pick === g.max_pick) return [{ phrase: 'Pick {n}', vars: { n: g.min_pick } }];
  const out: { phrase: string; vars: Record<string, number> }[] = [g.min_pick ? { phrase: 'At least {n}', vars: { n: g.min_pick } } : { phrase: 'Optional', vars: {} }];
  if (g.max_pick) out.push({ phrase: 'at most {n}', vars: { n: g.max_pick } });
  return out;
}
export interface AddonDraft { key: string; id: number | null; name_en: string; name_ar: string; price: string }
export interface GroupForm { name_en: string; name_ar: string; min_pick: string; max_pick: string; active: boolean; addons: AddonDraft[]; items: string[] }
const sarText = (h: number) => (h / 100).toFixed(2);
// riyals typed with or without commas, as halalas; a blank is 0 and anything else that is not a number is NaN
export const sarIn = (v: string) => { const s = String(v ?? '').replace(/,/g, '').trim(); if (!s) return 0; return /^\d+(\.\d{0,2})?$/.test(s) ? Math.round(Number(s) * 100) : NaN; };
export const groupForm = (g: PosGroup | null): GroupForm => ({
  name_en: g?.name_en ?? '', name_ar: g?.name_ar ?? '', min_pick: String(g?.min_pick ?? 0), max_pick: String(g?.max_pick ?? 0), active: g ? !!g.active : true,
  addons: (g?.addons.filter((a) => a.active) ?? []).map((a) => ({ key: `a${a.id}`, id: a.id, name_en: a.name_en, name_ar: a.name_ar ?? '', price: sarText(a.price_h) })),
  items: g ? [...g.items] : [],
});
export function groupProblem(f: GroupForm): string | null {
  if (!f.name_en.trim()) return 'Write the group’s name';
  const min = Number(f.min_pick || 0), max = Number(f.max_pick || 0);
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 0 || min > 30 || max > 30) return 'A group can ask for at most 30 add-ons';
  if (max && min > max) return 'The least to pick is more than the most';
  const rows = f.addons.filter((a) => a.name_en.trim() || a.name_ar.trim());
  if (rows.some((a) => !a.name_en.trim())) return 'Write each add-on’s name in English';
  if (rows.some((a) => Number.isNaN(sarIn(a.price)))) return 'Write each price in riyals, for example 2.50';
  if (new Set(rows.map((a) => a.name_en.trim().toLowerCase())).size !== rows.length) return 'Two add-ons in the group have the same name';
  if (min && rows.length < min) return 'The group has fewer add-ons than the cashier must pick';
  return null;
}
export const groupBody = (f: GroupForm) => ({
  name_en: f.name_en.trim(), name_ar: f.name_ar.trim(), min_pick: Number(f.min_pick || 0), max_pick: Number(f.max_pick || 0), active: f.active,
  addons: f.addons.filter((a) => a.name_en.trim() || a.name_ar.trim()).map((a) => ({ id: a.id, name_en: a.name_en.trim(), name_ar: a.name_ar.trim(), price_h: sarIn(a.price) })),
  items: [...new Set(f.items)],
});
export const menuFind = (m: PosMenuItem, q: string) => !q.trim() || `${m.name_en ?? ''} ${m.name_ar ?? ''} ${m.category_en ?? ''}`.toLowerCase().includes(q.trim().toLowerCase());

// ── discounts (GET /api/pos/discounts) ──
export interface PosDiscountRow { id: number; name_en: string; name_ar: string | null; kind: 'PERCENT' | 'AMOUNT'; percent_bp: number | null; amount_h: number | null; min_spend_h: number;
  valid_from: string | null; valid_to: string | null; branch_ids: number[]; active: boolean | number; from_lazywait?: boolean | number }
export interface PosDiscountsPage { discounts: PosDiscountRow[]; branches: { id: number; branch_name: string }[]; lazywait_active: number; can: { manage: boolean } }
export interface DiscountForm { name_en: string; name_ar: string; kind: 'PERCENT' | 'AMOUNT'; value: string; min_spend: string; valid_from: string; valid_to: string; active: boolean; branch_ids: number[] }
export const discountValue = (d: Pick<PosDiscountRow, 'kind' | 'percent_bp' | 'amount_h'>) =>
  (d.kind === 'PERCENT' ? `${+((d.percent_bp ?? 0) / 100).toFixed(2)}%` : sarText(d.amount_h ?? 0));
export const discountForm = (d: PosDiscountRow | null): DiscountForm => ({
  name_en: d?.name_en ?? '', name_ar: d?.name_ar ?? '', kind: d?.kind ?? 'PERCENT',
  value: d ? (d.kind === 'PERCENT' ? String(+((d.percent_bp ?? 0) / 100).toFixed(2)) : sarText(d.amount_h ?? 0)) : '',
  min_spend: sarText(d?.min_spend_h ?? 0), valid_from: d?.valid_from ?? '', valid_to: d?.valid_to ?? '', active: d ? !!d.active : true, branch_ids: d ? [...d.branch_ids] : [],
});
export function discountProblem(f: DiscountForm): string | null {
  if (!f.name_en.trim()) return 'Write the discount’s name';
  const v = sarIn(f.value);
  if (Number.isNaN(v) || v < 1) return f.kind === 'PERCENT' ? 'Write the percent, for example 10' : 'Write the amount in riyals, for example 5.00';
  if (f.kind === 'PERCENT' && v > 10000) return 'A discount cannot be more than 100%';
  if (Number.isNaN(sarIn(f.min_spend))) return 'Write the minimum order in riyals, for example 50.00';
  if (f.valid_from && f.valid_to && f.valid_to < f.valid_from) return 'The last day is before the first day';
  return null;
}
export const discountBody = (f: DiscountForm) => ({
  name_en: f.name_en.trim(), name_ar: f.name_ar.trim(), kind: f.kind,
  percent_bp: f.kind === 'PERCENT' ? sarIn(f.value) : null, amount_h: f.kind === 'AMOUNT' ? sarIn(f.value) : null,
  min_spend_h: sarIn(f.min_spend), valid_from: f.valid_from, valid_to: f.valid_to, active: f.active, branch_ids: [...new Set(f.branch_ids)],
});

// ── ZATCA (GET /api/pos/zatca, /api/pos/zatca/invoices) ──
export const ZATCA_UNIT: Record<string, [string, 'ok' | 'warn' | 'plain']> = { NONE: ['Not linked', 'plain'], COMPLIANCE: ['Checks running', 'warn'], READY: ['Linked', 'ok'] };
export const ZATCA_INV: Record<string, [string, 'ok' | 'warn' | 'bad' | 'plain']> = { PENDING: ['Waiting', 'plain'], REPORTED: ['Reported to ZATCA', 'ok'], WARNING: ['Reported with warnings', 'warn'],
  REJECTED: ['Refused', 'bad'], FAILED: ['Not sent', 'bad'], TRAINING: ['Training', 'plain'] };
export const ZATCA_ENV: Record<string, string> = { sandbox: 'Sandbox (developer portal)', simulation: 'Simulation', production: 'Production (real invoices)' };
export const ZATCA_WHY: Record<string, string> = { HASH: 'It was changed after the till signed it', CHAIN: 'It does not follow the till’s invoice before it' };
const ARABIC = { pattern: /[\u0621-\u064A]/, hint: 'In Arabic' }; // ZATCA wants the company's name and address in Arabic
export const ZATCA_FIELDS: [string, string, { max?: number; pattern?: RegExp; hint?: string }][] = [
  ['vat_number', 'VAT number', { max: 15, pattern: /^3\d{13}3$/, hint: '15 digits, starting and ending with 3' }], ['crn', 'Commercial registration number', { max: 10, pattern: /^\d{10}$/, hint: '10 digits' }],
  ['name', 'Registered name', ARABIC], ['street', 'Street', ARABIC], ['building', 'Building number', { max: 4, pattern: /^\d{4}$/, hint: '4 digits' }],
  ['district', 'District', ARABIC], ['city', 'City', ARABIC], ['postal_code', 'Postal code', { max: 5, pattern: /^\d{5}$/, hint: '5 digits' }], ['industry', 'Industry', {}],
];
export interface ZatcaSettings { env: string; vat_number: string; crn: string; name: string; street: string; building: string; district: string; city: string; postal_code: string; industry: string }
export interface ZatcaOverview { settings: Partial<ZatcaSettings>; complete: boolean; envs: string[]; counts: Record<string, number>;
  units: { id: number; branch_name: string; letter: string; name: string; training: boolean | number; status: string; onboarded_at: string | null; cert_ends_at?: string | null }[];
  // missing on a server from before these were added
  company?: { status: string; linked_at: string | null; cert_ends_at: string | null; counts: Record<string, number> }; // the ERP's own unit: invoices to companies
  branches?: { id: number; branch_name: string }[]; missing?: { terminal_id: number; letter: string; branch_name: string; n: number }[]; names?: { count: number; first: string[] } }
export interface ZatcaInvoice { id: number; number: string | null; icv: number; kind: string; branch_name: string; letter: string; received_at: string; status: string; result: { messages?: string[] } | null;
  issued_at?: string | null; problem?: string | null; reissue_at?: string | null; replaced_by_number?: string | null; old_env?: boolean; till_ready?: boolean }
/** A tax invoice (or its credit note) of a till sale to a company, made by the ERP (tax-core.ts has the words of its state). */
export interface TillTax { id: number; kind: 'INVOICE' | 'CREDIT'; number: string; state: TaxState; test: boolean; problem: string | null; messages: string[]; can_fix: boolean; can_resend?: boolean; xml: boolean;
  order_no: string; branch_name: string; sold_at: string; total_h: number; buyer_name: string; buyer_vat: string }
export interface TillTaxOne extends TillTax { buyer: PosBuyer; html: string | null }
/** What can be done with an invoice: one ZATCA refused is issued again by its till, one not sent is sent again as it is, one signed for another ZATCA environment is left alone. */
export const zatcaNext = (x: ZatcaInvoice): 'retry' | 'reissue' | 'asked' | 'replaced' | 'old' | null =>
  x.old_env && !x.replaced_by_number && ['PENDING', 'FAILED', 'REJECTED'].includes(x.status) ? 'old' : x.status === 'FAILED' ? 'retry' : x.status !== 'REJECTED' ? null : x.replaced_by_number ? 'replaced' : x.reissue_at ? 'asked' : 'reissue';
/** A unit's certificate ends within 30 days (or has ended): its till is linked again. */
export const zatcaCertSoon = (endsAt: string | null | undefined, nowMs: number) => !!endsAt && Date.parse(endsAt) - nowMs < 30 * 86400e3;
export const zatcaForm = (s: Partial<ZatcaSettings>): ZatcaSettings => ({ env: s.env || 'sandbox', vat_number: s.vat_number ?? '', crn: s.crn ?? '', name: s.name ?? '', street: s.street ?? '',
  building: s.building ?? '', district: s.district ?? '', city: s.city ?? '', postal_code: s.postal_code ?? '', industry: s.industry || 'Restaurant' });
export function zatcaProblem(f: ZatcaSettings): { field: string; phrase: string } | null {
  for (const [k, label, o] of ZATCA_FIELDS) {
    const v = (f[k as keyof ZatcaSettings] ?? '').trim();
    if (!v && k !== 'industry') return { field: k, phrase: label };
    if (v && o.pattern && !o.pattern.test(v)) return { field: k, phrase: label };
  }
  return null;
}
// changing the environment or the VAT number unlinks every till from ZATCA
export const zatcaUnlinks = (before: Partial<ZatcaSettings>, f: ZatcaSettings) =>
  !!before.vat_number && ((before.env || 'sandbox') !== f.env || (before.vat_number ?? '') !== f.vat_number.trim());
export const zatcaBody = (f: ZatcaSettings) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()]));
