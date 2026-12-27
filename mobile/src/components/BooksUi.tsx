// Shared pieces of the native books: the links between the statements, "Bring the books up to date", a CSV for the
// share sheet, an account row that opens its statement, and a row of label + amount for the statements.
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { os } from '@/components/OrdersUi';
import { Button, Note, T } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, CUST_ID, CUST_NOTE, amt, canBook, FA_CAT, FA_FUND, FA_LOC, type Acc, type Customer, type FaAsset, type Options } from '@/lib/books-core';
import { sarIn } from '@/lib/buy-core';
import type { SheetSpec } from '@/components/FormSheet';
import { shareText } from '@/lib/share-html';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

type Icon = React.ComponentProps<typeof Button>['icon'];
export function BooksNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, Icon][] = [['/books', 'Books Dashboard', 'speedometer-outline'], ['/books/balance-sheet', 'Balance Sheet', 'document-text-outline'], ['/books/profit-loss', 'Profit & Loss', 'bar-chart-outline'],
    ['/books/cash-flow', 'Cash Flow', 'cash-outline'], ['/books/trial-balance', 'Trial Balance', 'list-outline'], ['/books/journal', 'General Journal', 'reader-outline']];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

// the bookkeeping screens: manual journals, chart, settings, bank lines to book, books check, petty cash, fixed assets
export function LedgerNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, Icon][] = [['/books/journals', 'Manual Journals', 'create-outline'], ['/books/chart', 'Chart of Accounts', 'list-circle-outline'], ['/books/settings', 'Books Settings', 'settings-outline'],
    ['/books/bank-book', 'Bank Lines to Book', 'checkmark-done-outline'], ['/books/check', 'Books Check', 'shield-checkmark-outline'], ['/books/petty', 'Petty Cash', 'wallet-outline'], ['/books/customers', 'Customers', 'business-outline'], ['/books/fixed-assets', 'Fixed Assets', 'car-outline']];
  const { user } = useSession();
  if (canBook(user?.role)) all.push(['/books/periods', 'Month-End', 'lock-closed-outline']);
  all.push(['/books/lazywait', user?.role === 'ACCOUNTANT' ? 'Till Closings (LazyWait)' : 'Till Sales (LazyWait)', 'receipt-outline']);
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

// results and balances: branch results, profit plan, supplier and customer balances, VAT
export function ResultsNav({ except }: { except: string }) {
  const { t } = useSession();
  const all: [string, string, Icon][] = [['/books/branch-results', 'Branch Results', 'grid-outline'], ['/books/profit-plan', 'Profit Plan', 'calendar-outline'], ['/books/parties', 'Supplier & Customer Balances', 'people-outline'], ['/books/vat', 'VAT Return', 'receipt-outline']];
  return <View style={[os.row, { flexWrap: 'wrap' }]}>{all.filter(([h]) => h !== except).map(([h, l, i]) => <Button key={h} small kind="plain" icon={i} label={t(l)} onPress={() => router.push(h as never)} />)}</View>;
}

// accounts and the CFO can ask the server to bring the books up to date (it also does so by itself)
export function RefreshBooks() {
  const { t, user } = useSession();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (!canBook(user?.role)) return null;
  const go = async () => {
    setBusy(true);
    try { await api('POST', '/api/gl/refresh'); await qc.invalidateQueries({ queryKey: ['books'] }); Alert.alert(t('The books are up to date')); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  return <Button small kind="plain" icon="refresh-outline" busy={busy} label={t('Bring the books up to date')} onPress={go} />;
}

export function ShareCsv({ name, make }: { name: string; make: () => string }) {
  const { t } = useSession();
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try { await shareText(make(), `${name}.csv`, 'text/csv', 'public.comma-separated-values-text'); }
    catch (e) { Alert.alert(t('Something went wrong'), e instanceof Error ? t(e.message) : String(e)); }
    finally { setBusy(false); }
  };
  return <Button small kind="plain" icon="share-outline" busy={busy} label={t('Share (Excel)')} onPress={go} />;
}

export function SalesNote({ on }: { on: boolean }) {
  const { t } = useSession();
  return on ? null : <Note tone="info">{t('Sales are not in the books yet: they will come from the tills (LazyWait) once that link is set up. Until then the figures show costs and expenses only.')}</Note>;
}

// one line of a statement: a name (an account opens its statement for the period), then one or more amounts
export function AmtRow({ label, acc, from, to, values, bold, indent, sub }: { label?: string; acc?: Acc; from?: string; to?: string; values: (number | string)[]; bold?: boolean; indent?: boolean; sub?: string }) {
  const { lang } = useSession();
  const open = acc?.account_id ?? acc?.id;
  const name = acc ? accLabel(acc, lang) : label ?? '';
  const many = values.length > 2;
  const cells = values.map((v, i) => <T key={i} weight={bold ? '700' : '500'} style={{ minWidth: many ? 0 : 86, flexGrow: many ? 1 : 0, flexBasis: many ? 0 : 'auto', textAlign: 'right' }} color={typeof v === 'number' && v < 0 ? color.bad : undefined}>{typeof v === 'number' ? amt(v) : v}</T>);
  // three or more amounts (a comparison, or with the share of sales) go on their own line under the name, so a narrow
  // phone never cuts them or the name
  const body = many ? (
    <View style={[{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 4 }, indent && { paddingStart: space.md }]}>
      {name ? <T weight={bold ? '700' : '400'} color={open ? color.accent : undefined}>{name}</T> : null}
      {sub ? <T size="xs" muted>{sub}</T> : null}
      <View style={{ flexDirection: 'row', gap: space.sm }}>{cells}</View>
    </View>
  ) : (
    <View style={[os.line, indent && { paddingStart: space.md }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <T weight={bold ? '700' : '400'} color={open ? color.accent : undefined}>{name}</T>
        {sub ? <T size="xs" muted>{sub}</T> : null}
      </View>
      {cells}
    </View>
  );
  return open ? <Pressable onPress={() => router.push({ pathname: '/books/account', params: { account_id: String(open), from: from ?? '', to: to ?? '' } })} accessibilityRole="button">{body}</Pressable> : body;
}

// the form for a new fixed asset or a change to one (accounts)
export function faSheet(t: (p: string) => string, lang: string, o: Options, maint: { id: number; name: string }[], a: FaAsset | null, today: string, saved: (id: number) => void): SheetSpec {
  const cash = o.accounts.filter((x) => x.active && x.grp === 'CASH' && x.sys_key !== 'CLEARING').map((x) => ({ value: String(x.id), label: accLabel(x, lang) }));
  const none = { value: '', label: '—' };
  return {
    title: t(a ? 'Change asset' : 'New fixed asset'), ok: t('Save'), done: 'Saved',
    intro: t('Depreciation is booked at the end of every month, the same amount each month, starting with the month it went into use. Enter its useful life: nothing is assumed.'),
    fields: [
      { name: 'name', label: t('Name'), value: a?.name, required: true },
      { name: 'category', label: t('Kind'), kind: 'choose', value: a?.category || 'KITCHEN', options: Object.entries(FA_CAT).map(([value, l]) => ({ value, label: t(l) })) },
      { name: 'branch_id', label: t('Branch'), kind: 'choose', value: a?.branch_id ? String(a.branch_id) : '', options: [{ value: '', label: t('Not at a branch') }, ...o.branches.map((b) => ({ value: String(b.id), label: b.branch_name }))] },
      { name: 'location', label: t('If not at a branch'), kind: 'choose', value: a?.location || 'HEAD_OFFICE', options: Object.entries(FA_LOC).map(([value, l]) => ({ value, label: t(l) })) },
      { name: 'acquired_date', label: t('Went into use on'), kind: 'date', value: a?.acquired_date || today, required: true },
      { name: 'cost', label: t('Cost before VAT (SAR)'), kind: 'decimal', value: a ? sarIn(a.cost_h) : '', required: true },
      { name: 'vat', label: t('VAT paid (SAR)'), kind: 'decimal', value: a ? sarIn(a.vat_h) : '' },
      { name: 'salvage', label: t('Worth at the end (SAR)'), kind: 'decimal', value: a ? sarIn(a.salvage_h) : '' },
      { name: 'life_months', label: t('Useful life (months)'), kind: 'number', value: a ? String(a.life_months) : '', required: true },
      { name: 'funding', label: t('How it was paid for'), kind: 'choose', value: a?.funding || 'SUPPLIER', options: Object.entries(FA_FUND).map(([value, l]) => ({ value, label: t(l) })) },
      { name: 'supplier_id', label: t('Supplier (if bought on credit)'), kind: 'choose', value: a?.supplier_id ? String(a.supplier_id) : '', options: [none, ...(o.suppliers ?? []).map((x) => ({ value: String(x.id), label: x.name }))] },
      { name: 'paid_account_id', label: t('Paid from (if paid)'), kind: 'choose', value: a?.paid_account_id ? String(a.paid_account_id) : '', options: [none, ...cash] },
      { name: 'opening_accum', label: t('Depreciation already charged (if already owned)'), kind: 'decimal', value: a ? sarIn(a.opening_accum_h) : '' },
      { name: 'invoice_no', label: t('Invoice number'), value: a?.invoice_no ?? '' },
      { name: 'maint_asset_id', label: t('Same as maintenance vehicle or equipment'), kind: 'choose', value: a?.maint_asset_id ? String(a.maint_asset_id) : '', options: [none, ...maint.map((m) => ({ value: String(m.id), label: m.name }))] },
      { name: 'notes', label: t('Notes'), kind: 'long', value: a?.notes ?? '' },
    ],
    save: async (v) => { const r = await api<{ id: number }>(a ? 'PUT' : 'POST', a ? `/api/assets/${a.id}` : '/api/assets', v); saved(a ? a.id : r.id); },
  };
}

// a customer, new or changed (accounts)
export function custSheet(t: (p: string) => string, c: Customer | null): SheetSpec {
  return {
    title: t(c ? 'Change customer' : 'New customer'), ok: t('Save'), done: 'Customer saved', intro: t(CUST_NOTE),
    fields: [{ name: 'name', label: t('Name'), value: c?.name, required: true }, { name: 'name_ar', label: t('Name in Arabic'), value: c?.name_ar ?? '', max: 120 },
      { name: 'vat_number', label: t('VAT number (15 digits)'), value: c?.vat_number ?? '' }, { name: 'cr_number', label: t('CR number'), value: c?.cr_number ?? '' },
      { name: 'id_type', label: t('Another ID, if there is no VAT number'), kind: 'choose', value: c?.id_type ?? '', options: CUST_ID.map(([value, label]) => ({ value, label: t(label) })) }, { name: 'id_no', label: t('ID number'), value: c?.id_no ?? '', max: 20 },
      { name: 'contact_name', label: t('Contact person'), value: c?.contact_name ?? '' }, { name: 'phone', label: t('Phone'), value: c?.phone ?? '' }, { name: 'email', label: t('Email'), value: c?.email ?? '' },
      { name: 'credit_days', label: t('Days to pay'), kind: 'number', value: c?.credit_days != null ? String(c.credit_days) : '' }, { name: 'credit_limit', label: t('Credit limit (SAR)'), kind: 'decimal', value: c?.credit_limit_h != null ? sarIn(c.credit_limit_h) : '' },
      { name: 'street', label: t('Street'), value: c?.street ?? '', max: 120 }, { name: 'building', label: t('Building number (4 digits)'), kind: 'number', value: c?.building ?? '', max: 4 }, { name: 'district', label: t('District'), value: c?.district ?? '', max: 80 },
      { name: 'city', label: t('City'), value: c?.city ?? '', max: 80 }, { name: 'postal_code', label: t('Postal code (5 digits)'), kind: 'number', value: c?.postal_code ?? '', max: 5 },
      { name: 'address', label: t('Other address details'), kind: 'long', value: c?.address ?? '' },
      ...(c ? [{ name: 'active', label: t('Active'), kind: 'choose' as const, value: c.active ? '1' : '0', options: [{ value: '1', label: t('Yes') }, { value: '0', label: t('No') }] }] : [])],
    save: async (v) => { await api(c ? 'PUT' : 'POST', c ? `/api/ar/customers/${c.id}` : '/api/ar/customers', { ...v, active: v.active === undefined ? undefined : v.active === '1' }); },
  };
}
// money a customer paid (accounts): set against their oldest open invoices by the server
export function receiptSheet(t: (p: string) => string, lang: string, o: Options, customers: Customer[], cur: string | undefined, today: string): SheetSpec {
  return {
    title: t('Money received'), ok: t('Save'), done: 'Recorded', intro: t('It is set against the oldest open invoices of the customer by itself.'),
    fields: [{ name: 'customer_id', label: t('Customer'), kind: 'choose', required: true, value: cur ?? '', options: customers.filter((c) => c.active).map((c) => ({ value: String(c.id), label: c.name })) },
      { name: 'date', label: t('Date'), kind: 'date', required: true, value: today }, { name: 'amount', label: t('Amount (SAR)'), kind: 'decimal', required: true },
      { name: 'account_id', label: t('Into'), kind: 'choose', required: true, options: o.accounts.filter((a) => a.active && a.grp === 'CASH' && a.sys_key !== 'CLEARING').map((a) => ({ value: String(a.id), label: accLabel(a, lang) })) },
      { name: 'reference', label: t('Bank reference') }, { name: 'notes', label: t('Note'), kind: 'long' }],
    save: async (v) => { await api('POST', '/api/ar/receipts', v); },
  };
}
