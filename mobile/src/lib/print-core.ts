// Printing on the branch Epson printers, the parts that decide what is printed and when: the till's printer
// settings, the receipt and kitchen-ticket contents, and the queue of print jobs (a job waits on the iPad while
// the printer is off, out of paper or not set, and is tried again). Pure logic with the storage passed in, so
// it can be tested without an iPad or a printer (npm test). The printing itself is in printer.ts.
import type { OrderType, PosOrder, PosRefundKept } from './pos-core';
import type { TaxDoc } from './tax-core';

// the same as pos-core's sar (kept here so the tests can load this file on its own)
const sar = (h: number) => (h / 100).toFixed(2);

// ── the till's printers ──
// A printer found on the branch network. target is what Epson's SDK connects to (for example "TCP:192.168.1.50").
export interface PrinterRef { target: string; name: string; ip: string | null }
export interface PrintSettings {
  receipt: PrinterRef | null; // the counter printer: the customer's receipt
  kitchen: PrinterRef | null; // the kitchen printer: the ticket the kitchen cooks from (can be the same printer)
  autoReceipt: boolean; // print the receipt after each sale (else only on "Print")
  autoKitchen: boolean; // print the kitchen ticket after each sale
}
export const defaultPrintSettings = (): PrintSettings => ({ receipt: null, kitchen: null, autoReceipt: true, autoKitchen: true });

// ── what is printed ──
// Arabic does not print as text on Epson TM printers, so each slip is drawn on the iPad (PrintViews.tsx) and sent
// as a picture. These are the words and numbers on it, in both languages.
export interface SlipContext { branchName: string; tillLetter: string; tillName: string; training: boolean; cashierName: string | null; seller?: { name: string; vatNumber: string; address: string; env: string } | null }
export interface SlipLine { qty: number; nameEn: string; nameAr: string | null; size: string | null; amount: string | null; addons?: { en: string; ar: string | null }[] }
export interface Slip {
  kind: 'receipt' | 'kitchen';
  receiptNo: string; // A12: the till letter and the order's number on that till
  barcode: string; // printed under a kitchen ticket; scanning it marks the order ready (PRD: kitchen slip barcode)
  when: string; // local date and time, Riyadh
  orderType: OrderType;
  lines: SlipLine[];
  total: string | null; vat: string | null;
  subtotal?: string | null; discount?: { en: string; ar: string | null; amount: string } | null; // only when the order had a discount
  payments: { label: string; amount: string }[];
  change: string | null;
  note: string | null; customer: string | null;
  voided: boolean; training: boolean; reprint: boolean;
  // a ZATCA simplified tax invoice (or the credit note of a voided sale); null: a test receipt, not a tax invoice.
  // The printer prints the QR itself, under the picture.
  tax: { doc: 'invoice' | 'credit'; number: string; vatNumber: string; sellerName: string; sellerAddress: string; qr: string; test: boolean; creditFor?: string } | null;
  refund?: { of: string; reason: string } | null; // a refund slip: the receipt it gives money back for, and why
  company?: boolean; // a sale to a company: this receipt is not its tax invoice, which the ERP makes and the till prints apart
  full?: TaxDoc | null; // the full tax invoice itself (or its credit note), with everything printed on it
  ctx: SlipContext;
}

export const TYPE_EN: Record<OrderType, string> = { PICKUP: 'Pickup', DINE_IN: 'Dine-in', DELIVERY: 'Delivery', CALL_CENTER: 'Call centre', APP: 'Spicy Meal app', AGGREGATOR: 'Delivery app' };
export const TYPE_AR: Record<OrderType, string> = { PICKUP: 'استلام', DINE_IN: 'محلي', DELIVERY: 'توصيل', CALL_CENTER: 'مركز الاتصال', APP: 'تطبيق سبايسي ميل', AGGREGATOR: 'تطبيق توصيل' };

/** Riyadh local time as "20/12/2026 14:37" (the slip shows the branch's own clock, whatever the iPad is set to). */
export function riyadhTime(iso: string): string {
  const d = new Date(Date.parse(iso) + 3 * 3600e3); // Saudi Arabia has no daylight saving: UTC+3 all year
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

function payLabel(p: PosOrder['payments'][number]) {
  if (p.method === 'CASH') return 'Cash · نقدًا';
  if (p.method === 'CARD') return `${p.brand ?? 'Card'} · ${p.brand === 'Mada' ? 'مدى' : 'بطاقة'}${p.reference ? ` #${p.reference}` : ''}`;
  return p.brand ?? 'Other';
}

// the add-ons printed under their item (the kitchen needs them most); the price is in the line's amount
const slipAddons = (l: PosOrder['lines'][number]) => (l.addons ?? []).map((a) => ({ en: a.name || a.name_ar || '', ar: a.name_ar ?? null }));

/** The seller's address on a tax invoice, one line. */
export const sellerAddress = (s: { street: string; building: string; district: string; city: string; postalCode: string }) =>
  `${s.building} ${s.street}، ${s.district}، ${s.city} ${s.postalCode}`;

/** The customer's receipt for an order. changeH is the change given (only known at the moment of the sale). */
export function receiptSlip(o: PosOrder, ctx: SlipContext, opts: { changeH?: number | null; reprint?: boolean } = {}): Slip {
  const mark = o.status === 'VOIDED' && o.zatca_credit ? o.zatca_credit : o.zatca;
  const tax = mark && ctx.seller ? { doc: mark === o.zatca_credit ? 'credit' as const : 'invoice' as const, number: mark.number, vatNumber: ctx.seller.vatNumber, sellerName: ctx.seller.name, sellerAddress: ctx.seller.address, qr: mark.qr, test: ctx.seller.env !== 'production' } : null;
  return {
    kind: 'receipt', receiptNo: `${ctx.tillLetter}${o.seq}`, barcode: o.uuid, when: riyadhTime(o.created_at), orderType: o.order_type,
    lines: o.lines.map((l) => ({ qty: l.qty, nameEn: l.name_en, nameAr: l.name_ar, size: l.size, amount: sar(l.total_h), addons: slipAddons(l) })),
    total: sar(o.total_h), vat: sar(mark ? mark.vat_h : o.vat_h), tax,
    subtotal: o.discount_h ? sar(o.subtotal_h) : null,
    discount: o.discount_h ? { en: o.discount_name || 'Discount', ar: o.discount_name_ar ?? null, amount: `-${sar(o.discount_h)}` } : null,
    payments: o.payments.map((p) => ({ label: payLabel(p), amount: sar(p.amount_h) })),
    change: opts.changeH ? sar(opts.changeH) : null,
    note: o.note, customer: [o.customer_name, o.customer_phone].filter(Boolean).join(' · ') || null,
    voided: o.status === 'VOIDED', training: ctx.training || !!o.training, reprint: !!opts.reprint, company: !!o.buyer && !o.training, ctx,
  };
}

/** The slip of a refund: what was given back, the money and how, and its credit note when the till signs. */
export function refundSlip(o: PosOrder, r: PosRefundKept, ctx: SlipContext, opts: { reprint?: boolean } = {}): Slip {
  const base = receiptSlip(o, ctx, opts);
  const tax = r.zatca && ctx.seller ? { doc: 'credit' as const, number: r.zatca.number, vatNumber: ctx.seller.vatNumber, sellerName: ctx.seller.name, sellerAddress: ctx.seller.address, qr: r.zatca.qr,
    test: ctx.seller.env !== 'production', creditFor: o.zatca?.number ?? base.receiptNo } : null;
  return {
    ...base, when: riyadhTime(r.created_at), tax, refund: { of: base.receiptNo, reason: r.reason },
    lines: r.lines.map((x) => { const l = o.lines[x.line_seq - 1]; return { qty: x.qty, nameEn: l.name_en, nameAr: l.name_ar, size: l.size, amount: sar((l.total_h / l.qty) * x.qty), addons: slipAddons(l) }; }),
    subtotal: null, discount: null, change: null, note: null,
    total: sar(r.amount_h), vat: sar(r.zatca ? r.zatca.vat_h : r.vat_h),
    payments: r.payments.map((p) => ({ label: p.method === 'CASH' ? 'Cash back · نقدًا' : p.method === 'CARD' ? 'Back to card · إلى البطاقة' : 'Other · أخرى', amount: sar(p.amount_h) })),
  };
}

/** The full tax invoice of a sale to a company (or its credit note), as ZATCA accepted it. */
export function fullInvoiceSlip(o: PosOrder, d: TaxDoc, ctx: SlipContext): Slip {
  return { ...receiptSlip(o, ctx), when: riyadhTime(d.issued_at), lines: [], total: null, vat: null, subtotal: null, discount: null, payments: [], note: null, customer: null, voided: false, tax: null, company: false, full: d };
}

/** The kitchen's ticket: what to cook, big, with no prices. */
export function kitchenSlip(o: PosOrder, ctx: SlipContext, opts: { reprint?: boolean } = {}): Slip {
  return {
    ...receiptSlip(o, ctx, opts), kind: 'kitchen', barcode: `${ctx.tillLetter}${o.seq}`,
    lines: o.lines.map((l) => ({ qty: l.qty, nameEn: l.name_en, nameAr: l.name_ar, size: l.size, amount: null, addons: slipAddons(l) })),
    total: null, vat: null, subtotal: null, discount: null, payments: [], change: null, tax: null,
  };
}

// ── the queue of print jobs ──
export type PrinterRole = 'receipt' | 'kitchen';
export interface PrintJob {
  id: string; role: PrinterRole; slip: Slip; created_at: string;
  tries: number; error: string | null; next_at: string | null; // when to try again on its own; null = waits for "Print again"
}
export interface PrintQueue { jobs: PrintJob[] }
export interface PrintStore { get(): Promise<PrintQueue>; set(q: PrintQueue): Promise<void> }
export const MAX_AUTO_TRIES = 3; // then the job waits for the cashier to tap "Print again"
const RETRY_MS = [10_000, 30_000, 60_000];

// Read-change-write of the queue, one after another, so two jobs finishing together do not overwrite each other.
const queues = new WeakMap<PrintStore, Promise<unknown>>();
export function updatePrints(store: PrintStore, change: (q: PrintQueue) => PrintQueue): Promise<PrintQueue> {
  const run = (queues.get(store) ?? Promise.resolve()).catch(() => undefined).then(async () => {
    const next = change(await store.get());
    await store.set(next);
    return next;
  });
  queues.set(store, run);
  return run;
}

export function addJobs(store: PrintStore, jobs: Omit<PrintJob, 'tries' | 'error' | 'next_at'>[]) {
  // nothing is dropped on its own: a slip leaves the queue only once it printed or the cashier removed it, so a long
  // printer outage never loses a paid order's receipt or kitchen ticket
  return updatePrints(store, (q) => ({ jobs: [...q.jobs, ...jobs.map((j) => ({ ...j, tries: 0, error: null, next_at: j.created_at }))] }));
}
/** The next job to print now: the oldest one that is due and whose printer is set. */
export function nextJob(q: PrintQueue, settings: PrintSettings, now: Date): PrintJob | null {
  return q.jobs.find((j) => j.next_at !== null && Date.parse(j.next_at) <= now.getTime() && !!settings[j.role]) ?? null;
}
export function jobDone(store: PrintStore, id: string) {
  return updatePrints(store, (q) => ({ jobs: q.jobs.filter((j) => j.id !== id) }));
}
export function jobFailed(store: PrintStore, id: string, error: string, now: Date) {
  return updatePrints(store, (q) => ({
    jobs: q.jobs.map((j) => {
      if (j.id !== id) return j;
      const tries = j.tries + 1;
      return { ...j, tries, error, next_at: tries < MAX_AUTO_TRIES ? new Date(now.getTime() + RETRY_MS[tries - 1]).toISOString() : null };
    }),
  }));
}
/** "Print again" on a job that stopped trying (or all of them). */
export function retryJobs(store: PrintStore, now: Date, id?: string) {
  return updatePrints(store, (q) => ({ jobs: q.jobs.map((j) => (!id || j.id === id ? { ...j, tries: 0, next_at: now.toISOString() } : j)) }));
}
export function dropJob(store: PrintStore, id: string) { return jobDone(store, id); }
/** Jobs the cashier should see: those that failed at least once. */
export const stuckJobs = (q: PrintQueue) => q.jobs.filter((j) => j.error);

/** A short slip to check a printer is set right: which printer it is and what it is used for. */
export function testSlip(role: PrinterRole, p: PrinterRef, ctx: SlipContext, now: Date): Slip {
  return {
    kind: role, receiptNo: 'TEST', barcode: 'TEST', when: riyadhTime(now.toISOString()), orderType: 'PICKUP',
    lines: [{ qty: 1, nameEn: `Test print: ${role === 'receipt' ? 'receipts' : 'kitchen tickets'}`, nameAr: role === 'receipt' ? 'طباعة تجريبية: الإيصالات' : 'طباعة تجريبية: تذاكر المطبخ', size: `${p.name}${p.ip ? ` · ${p.ip}` : ''}`, amount: null }],
    total: null, vat: null, payments: [], change: null, note: null, customer: null, voided: false, training: ctx.training, reprint: false, tax: null, ctx,
  };
}

/** A printer typed in by its IP address (when the iPad cannot find it on the network by itself). */
export function printerFromIp(ip: string): PrinterRef | null {
  const v = ip.trim();
  const parts = v.split('.');
  if (parts.length !== 4 || !parts.every((x) => /^\d{1,3}$/.test(x) && Number(x) <= 255)) return null;
  return { target: `TCP:${v}`, name: 'Epson', ip: v };
}

/** The jobs to add after a sale, by the till's settings: only for a printer that is set and printing on its own. */
export function jobsForSale(settings: PrintSettings, slips: { receipt: Slip; kitchen: Slip }, now: Date, id: () => string) {
  const out: Omit<PrintJob, 'tries' | 'error' | 'next_at'>[] = [];
  if (settings.receipt && settings.autoReceipt) out.push({ id: id(), role: 'receipt', slip: slips.receipt, created_at: now.toISOString() });
  if (settings.kitchen && settings.autoKitchen) out.push({ id: id(), role: 'kitchen', slip: slips.kitchen, created_at: now.toISOString() });
  return out;
}
