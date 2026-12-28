// The full tax invoice of a sale to a company, the till's part: when to ask who is buying, the buyer's details and what is
// wrong with them, and the state of the invoice the ERP makes (spicymeal-wms/src/tilltax.js). ZATCA: a company or someone
// registered for VAT needs a full tax invoice from SAR 1,000 before VAT, and may ask for one below that; a person who is not
// registered always gets the till's own simplified one. Pure logic, tested without an iPad (npm test).
import type { PosBuyer, PosOrder } from './pos-core';

export const ASK_FROM_H = 100_000; // SAR 1,000 before VAT
/** The sale is big enough that a company buying it must have a full tax invoice (totals include VAT). */
export const mustAsk = (totalH: number) => Math.round((totalH * 100) / 115) >= ASK_FROM_H;

export const emptyBuyer = (): PosBuyer => ({ name: '', vat_number: '', id_type: '', id_no: '', street: '', building: '', district: '', city: '', postal_code: '' });
/** The other numbers ZATCA takes for a buyer without a VAT number. */
export const BUYER_ID: [string, string][] = [['CRN', 'CR number'], ['700', 'Unified number (700)'], ['NAT', 'National ID'], ['IQA', 'Iqama'], ['TIN', 'Tax number (TIN)'], ['MOM', 'MOMRAH licence'], ['MLS', 'MHRSD licence'], ['SAG', 'MISA licence'], ['GCC', 'GCC ID'], ['PAS', 'Passport'], ['OTH', 'Other']];

const latin = (v: string) => v.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660));
/** The details as they are sent: Arabic digits as Latin ones, numbers without spaces. */
export function cleanBuyer(b: PosBuyer): PosBuyer {
  const no = (v: string) => latin(v).replace(/[\s-]/g, '');
  return { ...b, name: b.name.trim(), vat_number: no(b.vat_number), id_no: no(b.id_no), id_type: b.id_no.trim() ? b.id_type : '', street: b.street.trim(), building: no(b.building), district: b.district.trim(), city: b.city.trim(), postal_code: no(b.postal_code) };
}
export const isVat = (v: string) => /^3\d{13}3$/.test(latin(v).replace(/[\s-]/g, ''));
/** What is wrong with the buyer's details, in words; null when ZATCA can take them (the server checks the same). */
export function buyerProblem(raw: PosBuyer, ourVat?: string | null): string | null {
  const b = cleanBuyer(raw);
  if (!b.vat_number && !b.id_no) return 'Type the VAT number, or another ID number';
  if (b.vat_number && !isVat(b.vat_number)) return 'The VAT number has 15 digits and starts and ends with 3';
  if (b.vat_number && b.vat_number === ourVat) return 'This is our own VAT number. Enter the customer’s';
  if (b.id_no && !b.id_type) return 'Choose the ID type from the list';
  if (b.id_no && ['CRN', '700', 'NAT', 'IQA', 'TIN'].includes(b.id_type) && !/^\d{10}$/.test(b.id_no)) return 'This ID number has 10 digits';
  if (b.id_no && !/^[A-Za-z0-9]+$/.test(b.id_no)) return 'The ID number has letters and digits only';
  if (!/[\u0621-\u064A]/.test(b.name)) return 'Write the customer’s name in Arabic, as ZATCA wants it';
  if (!b.street) return 'Type the street';
  if (!/^\d{4}$/.test(b.building)) return 'The building number has 4 digits';
  if (!b.district) return 'Type the district';
  if (!b.city) return 'Type the city';
  if (!/^\d{5}$/.test(b.postal_code)) return 'The postal code has 5 digits';
  return null;
}

// ── what GET /api/pos/zatca/sale/:uuid returns ──
export type TaxState = 'PENDING' | 'CLEARED' | 'WARNING' | 'REJECTED' | 'DETAILS' | 'NOT_LINKED' | 'OLD_ENV' | 'NOT_ISSUED';
interface Party { name: string; vatNumber: string | null; crn?: string; idType?: string | null; idNo?: string | null; street: string; building: string; district: string; city: string; postalCode: string }
export interface TaxDoc {
  kind: 'INVOICE' | 'CREDIT'; number: string; issued_at: string; supply_date: string; seller: Party; buyer: Party;
  lines: { name: string; qty: number; price_h: number; net_h: number; vat_h: number }[];
  allowance_h: number; charge_h: number; taxable_h: number; vat_h: number; rounding_h: number; payable_h: number;
  credit_for: string | null; reason: string | null; qr: string; test: boolean;
  rounding_only?: boolean; // the amount taken off is rounding: the sale had no discount
}
export interface TaxRow { id: number; kind: 'INVOICE' | 'CREDIT'; number: string; state: TaxState; test: boolean; problem: string | null; messages: string[]; can_fix: boolean; slip: TaxDoc | null }
export interface SaleTax { buyer: PosBuyer; docs: TaxRow[] }
type Tone = 'ok' | 'warn' | 'bad' | 'plain';
export const TAX_STATE: Record<TaxState, [string, Tone]> = {
  PENDING: ['Waiting for ZATCA', 'warn'], CLEARED: ['Accepted by ZATCA', 'ok'], WARNING: ['Accepted with a warning', 'ok'], REJECTED: ['Refused by ZATCA', 'bad'], DETAILS: ['Tax details missing', 'bad'],
  NOT_LINKED: ['Not linked to ZATCA', 'warn'], OLD_ENV: ['From another ZATCA environment', 'plain'], NOT_ISSUED: ['Not needed: the sale was voided first', 'plain'],
};
/** Some of the sale's documents are still on their way, so the screen looks again on its own. */
export const stillComing = (x: SaleTax | null) => !!x?.docs.some((d) => d.state === 'PENDING');
/** Not finished: someone still has to act (here or in the office), so the screen looks again now and then. */
export const stillOpen = (x: SaleTax | null) => !!x?.docs.some((d) => ['PENDING', 'REJECTED', 'DETAILS', 'NOT_LINKED'].includes(d.state));
/** The one state the list of sales shows: what needs someone first, then what is still coming, else the invoice's own. */
export function saleState(x: SaleTax | null): TaxState | null {
  const all = x?.docs.map((d) => d.state) ?? [];
  return (['REJECTED', 'DETAILS', 'NOT_LINKED', 'PENDING'] as const).find((s) => all.includes(s)) ?? all[0] ?? null;
}
/** The sale gets its tax invoice from the ERP, not from this iPad. */
export const isCompanySale = (o: Pick<PosOrder, 'buyer' | 'training'>) => !!o.buyer && !o.training;
