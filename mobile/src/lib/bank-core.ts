// Bank statement, native (the website's public/bank.js): bank lines, matching one line, importing a statement file,
// the import history, the month's reconciliation and the bank accounts. Pure functions only, so they can be tested.
import type { Tone } from './me-core';

export const BK_STATUS: Record<string, [string, Tone]> = { UNMATCHED: ['To match', 'gold'], PARTLY: ['Partly matched', 'info'], MATCHED: ['Matched', 'ok'], ASIDE: ['Set aside', 'plain'], MONEY_IN: ['Money in', 'plain'], TRANSFER: ['Between our accounts', 'ok'], VOID: ['Voided', 'bad'] };
export const BK_VIEWS: [string, string][] = [['TO_MATCH', 'Still to match'], ['MATCHED', 'Matched'], ['ASIDE', 'Set aside'], ['MONEY_IN', 'Money in'], ['TRANSFER', 'Between our accounts'], ['VOID', 'Voided'], ['ALL', 'All']];
export const BK_KIND: Record<string, [string, Tone]> = { PAYMENT: ['Payment already recorded', 'ok'], DUE: ['Due payment', 'gold'], NEEDS_INVOICE: ['Invoice not recorded yet', 'plain'],
  REQUEST: ['Payment request — approved', 'gold'], REQUEST_PAID: ['Payment request — already paid', 'ok'],
  INVOICE: ['Customer invoice', 'gold'], CUSTOMER: ['All a customer owes', 'gold'], RECEIPT: ['Money received already recorded', 'ok'],
  TRANSFER: ['Transfer between our accounts', 'ok'], GOV_FEE: ['Government fee (GR)', 'gold'] };
export const BK_HOW: Record<string, string> = { REFERENCE: 'Paired by the bank’s reference', AMOUNT: 'Paired by amount and day: the bank calls both lines a transfer', HAND: 'Paired by hand' };
export const BK_FIELDS: Record<string, string[]> = {
  date: ['transaction date', 'txn date', 'trans date', 'posting date', 'booking date', 'date', 'value date', 'تاريخ العملية', 'تاريخ الحركة', 'التاريخ', 'تاريخ'],
  description: ['description', 'transaction description', 'details', 'transaction details', 'narration', 'narrative', 'particulars', 'remarks', 'البيان', 'الوصف', 'التفاصيل', 'تفاصيل العملية', 'الشرح'],
  debit: ['debit', 'debit amount', 'withdrawal', 'withdrawals', 'dr', 'money out', 'paid out', 'مدين', 'المدين', 'سحب', 'السحوبات', 'مبلغ مدين', 'الخصم', 'خصم'],
  credit: ['credit', 'credit amount', 'deposit', 'deposits', 'cr', 'money in', 'paid in', 'دائن', 'الدائن', 'ايداع', 'إيداع', 'الإيداع', 'الإيداعات', 'مبلغ دائن'],
  amount: ['amount', 'transaction amount', 'txn amount', 'المبلغ', 'مبلغ', 'مبلغ العملية'],
  type: ['type', 'dr cr', 'dr/cr', 'debit credit', 'transaction type', 'cr dr', 'نوع العملية', 'النوع', 'نوع'],
  reference: ['reference', 'reference number', 'reference no', 'ref', 'ref no', 'transaction reference', 'bank reference', 'transaction id', 'cheque no', 'المرجع', 'رقم المرجع', 'الرقم المرجعي', 'مرجع', 'معرف العملية', 'رقم العملية'],
  beneficiary: ['beneficiary', 'beneficiary name', 'payee', 'counterparty', 'party', 'المستفيد', 'اسم المستفيد', 'الطرف المقابل'],
  balance: ['balance', 'running balance', 'available balance', 'closing balance', 'الرصيد', 'رصيد'],
};
export const BK_FIELD_LABEL: Record<string, string> = { date: 'Date', description: 'Description', debit: 'Money out (debit)', credit: 'Money in (credit)', amount: 'Amount', type: 'Debit / credit word', reference: 'Bank reference', beneficiary: 'Beneficiary', balance: 'Balance' };
export type BkMode = 'SEPARATE' | 'SIGNED' | 'TYPE';
export const BK_MODE_FIELDS: Record<BkMode, string[]> = { SEPARATE: ['date', 'description', 'debit', 'credit', 'reference', 'beneficiary', 'balance'], SIGNED: ['date', 'description', 'amount', 'reference', 'beneficiary', 'balance'], TYPE: ['date', 'description', 'amount', 'type', 'reference', 'beneficiary', 'balance'] };
export const BK_OUTCOME: Record<string, [string, Tone]> = { IMPORT: ['Will be imported', 'ok'], DUPLICATE: ['Already here — left out', 'gold'], DUPLICATE_KEPT: ['Duplicate — kept', 'info'], SKIPPED: ['Skipped', 'plain'], REJECTED: ['Has a problem', 'bad'] };
export const BK_DONE: Record<string, string> = { IMPORT: 'Imported', DUPLICATE: 'Duplicate — left out', DUPLICATE_KEPT: 'Duplicate — kept', SKIPPED: 'Skipped', REJECTED: 'Rejected' };

export interface BankAccount { id: number; name: string; bank_name: string | null; last4: string | null; active: number; line_count?: number; last_date?: string | null;
  layout?: { sheet_name: string | null; header_row: number; headings: Record<string, string>; amount_mode: BkMode; negative_is: 'DEBIT' | 'CREDIT'; date_order: 'AUTO' | 'DMY' | 'MDY' } | null }
export interface BankRow { id: number; code: string; txn_date: string; description: string; beneficiary: string | null; reference: string | null; amount_h: number; direction: 'DEBIT' | 'CREDIT'; matched_h: number; available_h: number; status: string; aside_reason: string | null }
export interface BankLines { can_edit: boolean; can_manage: boolean; accounts: BankAccount[]; account: BankAccount | null; view: string; today: string; rows: BankRow[]; more?: number;
  totals: { to_match: number; to_match_h: number; matched_h: number; aside_h: number; credit_h: number } }
export interface Suggestion { kind: string; amount_h: number; date: string | null; reasons: string[]; matchable: boolean; why?: string; occurrence_id?: number; payment_id?: number; code?: string; name?: string; payee?: string;
  outstanding_h?: number; paid_date?: string; pr_id?: number; number?: string; supplier_name?: string; total_h?: number; customer_id?: number; customer_name?: string; invoice_ids?: number[]; open_h?: number;
  einvoice_no?: string; receipt_id?: number; receipt_date?: string; reference?: string;
  line_id?: number; account_name?: string; description?: string; direction?: 'DEBIT' | 'CREDIT'; fee_id?: number; category?: string; branch_name?: string | null }
export interface BankMatch { id: number; occurrence_id: number; occ_code: string; name: string; payee: string | null; paid_date: string; amount_h: number; by_name: string; matched_at: string; created_payment: number; undone_at: string | null; undone_by_name?: string; undo_reason?: string }
export interface BankLine extends BankRow { account_id: number; account_name: string; source: string; import_id: number | null; import_file?: string; import_row: number | null; created_by_name?: string;
  kept_duplicate: number; dup_reason: string | null; aside_at: string | null; aside_by_name?: string; void_at: string | null; void_by_name?: string; void_reason: string | null; booked_kind: string | null;
  closed: boolean; can_edit: boolean; can_void: boolean; search: string; suggestions: Suggestion[]; matches: BankMatch[];
  request: { id: number; number: string; supplier_id: number; payee: string; paid_date: string; payment_ref: string | null; total_h: number; by_name: string | null; at: string } | null;
  transfer?: { id: number; how: string; made_at: string; made_by_name: string | null; side: 'OUT' | 'IN'; other: { id: number; code: string; txn_date: string; account_name: string; description: string } } | null;
  receipts: { id: number; number: string; customer_id: number; customer_name: string; receipt_date: string; amount_h: number; by_name: string; bank_made: number }[] }
export interface CheckRow { row_number: number; txn_date: string | null; raw_date: string; description: string | null; reference: string | null; amount_h: number; direction: string; outcome: string; errors: string[]; duplicate: { kind: 'EXISTING' | 'FILE'; code?: string; row_number?: number } | null }
export interface BankCheck { saved?: boolean; import_id?: number; rows: CheckRow[];
  summary: { imported: number; duplicate: number; duplicate_kept: number; skipped: number; rejected: number; debit_h: number; credit_h: number; debit_count: number; credit_count: number; date_from: string | null; date_to: string | null; date_order: string; balance_check: { ok: boolean; breaks: number } | null; kept_existing: number } }
export interface BankImportRec { id: number; account_id: number; account_name: string; file_name: string; by_name: string; imported_at: string; date_from: string | null; date_to: string | null; imported_count: number; duplicate_count: number; skipped_count: number; rejected_count: number; debit_h: number; credit_h: number }
export interface Recon { account: { id: number; name: string } | null; accounts: { id: number; name: string }[]; month: string; today: string; month_over: boolean; can_close: boolean; can_reopen: boolean;
  closing: { by_name: string; closed_at: string; note: string | null } | null; figures: { debit_h: number; debit_count: number; matched_h: number; aside_h: number; open_h: number; open_count: number; line_count: number };
  open: BankRow[]; not_at_bank: { occurrence_id: number; code: string; name: string; payee: string | null; reference: string | null; paid_date: string; amount_h: number }[]; not_at_bank_h: number;
  history: { month: string; by_name: string; closed_at: string; reopened_at: string | null; reopened_by_name: string | null; reopen_reason: string | null }[] }

export const accountName = (a: Pick<BankAccount, 'name' | 'bank_name' | 'last4'>) => `${a.name}${a.bank_name ? ` · ${a.bank_name}` : ''}${a.last4 ? ` · …${a.last4}` : ''}`;
// one suggestion as the website shows it: its code, what it is, who, and the word under its date
export function sugText(s: Suggestion): { code: string; what: string; who: string; when: string } {
  if (s.kind === 'REQUEST' || s.kind === 'REQUEST_PAID') return { code: s.number ?? '', what: s.supplier_name !== s.payee ? s.supplier_name ?? '' : 'Supplier payment', who: s.payee ?? '', when: s.kind === 'REQUEST' ? 'approved' : 'paid' };
  if (s.kind === 'INVOICE') return { code: s.number ?? '', what: s.einvoice_no ? `e-invoice ${s.einvoice_no}` : 'Customer invoice', who: s.customer_name ?? '', when: 'due' };
  if (s.kind === 'CUSTOMER') return { code: s.number ?? '', what: 'Oldest first', who: s.customer_name ?? '', when: '' };
  if (s.kind === 'RECEIPT') return { code: s.number ?? '', what: s.reference || 'Money received', who: s.customer_name ?? '', when: 'received' };
  if (s.kind === 'TRANSFER') return { code: s.code ?? '', what: (s.description ?? '').slice(0, 60), who: s.account_name ?? '', when: s.direction === 'CREDIT' ? 'arrived' : 'left' };
  if (s.kind === 'GOV_FEE') return { code: s.code ?? '', what: `${s.category ?? ''}: ${s.description ?? ''}`, who: s.branch_name ?? '', when: 'paid' };
  return { code: s.code ?? '', what: s.name ?? '', who: s.payee ?? '', when: s.kind === 'PAYMENT' ? 'paid' : 'due' };
}
// What the file's amounts look like, from the columns that were found.
export function modeFor(map: Record<string, number | ''>): BkMode {
  const has = (k: string) => map[k] !== '' && map[k] != null;
  return has('debit') || has('credit') ? 'SEPARATE' : has('type') ? 'TYPE' : has('amount') ? 'SIGNED' : 'SEPARATE';
}
// The layout kept from the last import into this account, found again by its headings' words; null when a heading
// it names is not in the file (then the columns are worked out as for a new bank).
export function findLayout(lay: BankAccount['layout'], sheets: { name: string; rows: string[][] }[], current: number) {
  if (!lay) return null;
  const norm = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const si = lay.sheet_name ? sheets.findIndex((x) => x.name === lay.sheet_name) : -1;
  const sheet = si >= 0 ? si : current, rows = sheets[sheet].rows;
  for (const hr of [lay.header_row, ...rows.slice(0, 20).map((_, i) => i)].filter((i) => i < rows.length)) {
    const heads = (rows[hr] ?? []).map(norm), map: Record<string, number | ''> = {};
    if (!Object.entries(lay.headings).every(([k, h]) => { const c = heads.indexOf(norm(h)); map[k] = c; return c >= 0; })) continue;
    return { sheet, header: hr, map: Object.fromEntries(Object.keys(BK_FIELDS).map((k) => [k, map[k] ?? ''])) as Record<string, number | ''>, mode: lay.amount_mode, negative: lay.negative_is, order: lay.date_order };
  }
  return null;
}
// The rows to send, with the same checks the website makes before sending (a problem is the words to show).
export function statementRows(rows: string[][], header: number, map: Record<string, number | ''>, mode: BkMode): { rows?: Record<string, string | number>[]; problem?: string } {
  const has = (k: string) => map[k] !== '' && map[k] != null;
  const fields = BK_MODE_FIELDS[mode];
  if (!has('date')) return { problem: 'Choose the column for the date' };
  if (mode === 'SEPARATE' ? !has('debit') && !has('credit') : !has('amount')) return { problem: 'Choose the column for the amount' };
  if (mode === 'TYPE' && !has('type')) return { problem: 'Choose the column that says debit or credit' };
  if (!has('description') && !has('beneficiary') && !has('reference')) return { problem: 'Choose the column for the description' };
  const cols = fields.filter(has).map((k) => String(map[k]));
  if (new Set(cols).size !== cols.length) return { problem: 'Each column can be used only once' };
  const out: Record<string, string | number>[] = [];
  rows.forEach((row, i) => {
    if (i <= header || row.every((c) => !c)) return;
    const o: Record<string, string | number> = { row_number: i + 1 };
    for (const k of fields) if (has(k)) o[k] = String(row[Number(map[k])] ?? '').slice(0, 600);
    out.push(o);
  });
  if (!out.length) return { problem: 'The file has no rows to import' };
  if (out.length > 8000) return { problem: 'The file has too many rows (at most 8000). Split it into shorter periods.' };
  return { rows: out };
}
// The layout to keep with the account, so the next statement from the same bank is read the same way.
export function layoutOf(sheet: { name: string; rows: string[][] }, header: number, map: Record<string, number | ''>, mode: BkMode, negative: string, order: string) {
  const heads = sheet.rows[header] ?? [], headings: Record<string, string> = {};
  for (const k of BK_MODE_FIELDS[mode]) if (map[k] !== '' && map[k] != null && String(heads[Number(map[k])] ?? '').trim()) headings[k] = String(heads[Number(map[k])]).trim().slice(0, 80);
  return { sheet_name: sheet.name, header_row: header, headings, amount_mode: mode, negative_is: negative, date_order: order };
}

// ── links from the website's addresses to the native screens ──
export type NativeRoute = { pathname: string; params?: Record<string, string> };
export function bankRoute(href: string, role: string | undefined): NativeRoute | null {
  const r = role ?? '';
  if (!['ACCOUNTANT', 'CFO', 'ADMIN'].includes(r)) return null;
  const [path, q = ''] = href.split('?');
  const query = Object.fromEntries(new URLSearchParams(q));
  let m: RegExpMatchArray | null;
  if (path === '#/bank') return { pathname: '/bank', params: query };
  if ((m = path.match(/^#\/bank\/lines\/(\d+)$/))) return { pathname: '/bank/line/[id]', params: { id: m[1], ...query } };
  if (path === '#/bank/import') return r === 'ADMIN' ? { pathname: '/bank', params: query } : { pathname: '/bank/import', params: query };
  if ((m = path.match(/^#\/bank\/imports\/(\d+)$/))) return { pathname: '/bank/imports', params: { id: m[1] } };
  if (path === '#/bank/imports') return { pathname: '/bank/imports' };
  if (path === '#/bank/reconciliation') return { pathname: '/bank/reconcile', params: query };
  if (path === '#/bank/accounts') return { pathname: '/bank/accounts' };
  return null;
}
