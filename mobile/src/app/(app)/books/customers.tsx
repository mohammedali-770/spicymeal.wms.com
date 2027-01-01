// Customers, native (the website's #/receivables): the companies invoiced for catering, events and corporate meals,
// with what each owes; the invoices and credit notes; the money received; and the aging. Accounts add customers,
// write invoices and record money received; the CFO cancels a receipt.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, custSheet, LedgerNav, receiptSheet, ShareCsv } from '@/components/BooksUi';
import { DateTimeField } from '@/components/DateTimeField';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, AGING, amt, AR_TABS, csvOf, sarNum, type Aging, ZI_WORD, type CustInvoiceRow, type CustReceipt, type Customer, type Options } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

type Tab = 'customers' | 'invoices' | 'receipts' | 'aging';
export default function CustomersScreen() {
  const p = useLocalSearchParams<{ tab?: string; open?: string; customer_id?: string }>();
  const { t, lang, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT', cfo = user?.role === 'CFO';
  const today = user?.today ?? riyadhToday();
  const [tab, setTab] = useState<Tab>((AR_TABS.some(([k]) => k === p.tab) ? p.tab : 'customers') as Tab);
  const [open, setOpen] = useState(p.open === '1');
  const [on, setOn] = useState('');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const c = useQuery({ queryKey: ['books', 'ar', 'customers'], queryFn: () => api<Customer[]>('GET', '/api/ar/customers') });
  const inv = useQuery({ queryKey: ['books', 'ar', 'invoices', open], enabled: tab === 'invoices', placeholderData: keepPreviousData, queryFn: () => api<CustInvoiceRow[]>('GET', `/api/ar/invoices?open=${open ? '1' : ''}`) });
  const rec = useQuery({ queryKey: ['books', 'ar', 'receipts'], enabled: tab === 'receipts', queryFn: () => api<CustReceipt[]>('GET', '/api/ar/receipts') });
  const ag = useQuery({ queryKey: ['books', 'ar', 'aging', on], enabled: tab === 'aging', placeholderData: keepPreviousData, queryFn: () => api<Aging>('GET', `/api/ar/aging?date=${on}`) });
  const o = useQuery({ queryKey: ['books', 'options'], queryFn: () => api<Options>('GET', '/api/gl/options') });
  const cur = { customers: c, invoices: inv, receipts: rec, aging: ag }[tab];
  const reload = () => { void c.refetch(); if (tab !== 'customers') void cur.refetch(); };
  useFocusEffect(useCallback(() => { reload(); }, [tab])); // eslint-disable-line react-hooks/exhaustive-deps
  const customers = c.data ?? [];
  const csv = () => {
    if (tab === 'customers') return csvOf([t('Customer'), t('VAT number'), t('Open invoices'), t('Owes (SAR)'), t('Overdue (SAR)')], customers.map((x) => [x.name, x.vat_number ?? '', x.open_invoices, sarNum(x.owed_h), sarNum(x.overdue_h)]));
    if (tab === 'invoices') return csvOf([t('Number'), t('Kind'), t('Date'), t('Customer'), t('Due'), t('E-invoice number'), t('Before VAT'), t('VAT'), t('Total'), t('Still owed'), t('Status')],
      (inv.data ?? []).map((i) => [i.number, t(i.kind === 'CREDIT' ? 'Credit note' : 'Invoice'), i.invoice_date, i.customer_name, i.due_date ?? '', i.einvoice_no ?? '', sarNum(i.subtotal_h), sarNum(i.vat_h), sarNum(i.total_h), sarNum(i.open_h), t(i.status === 'CANCELLED' ? 'Cancelled' : 'Issued')]));
    if (tab === 'receipts') return csvOf([t('Number'), t('Date'), t('Customer'), t('Amount (SAR)'), t('Bank reference'), t('Status')], (rec.data ?? []).map((r) => [r.number, r.receipt_date, r.customer_name, sarNum(r.amount_h), r.reference ?? '', t(r.status === 'CANCELLED' ? 'Cancelled' : 'Posted')]));
    return csvOf([t('Customer'), ...AGING.map(([, l]) => t(l)), t('Total')], (ag.data?.rows ?? []).map((r) => [r.customer_name, ...AGING.map(([k]) => sarNum(Number(r[k as keyof typeof r]) || 0)), sarNum(r.total_h)]));
  };
  const openCust = (id: number) => router.push({ pathname: '/books/customer/[id]', params: { id: String(id) } });
  return (
    <Screen>
      <TopBar title={t('Customers')} icon="business" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={cur.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('Customers')} sub={t('Invoices to companies (catering, events, corporate meals) and the money they pay')} icon="business" />
        <LedgerNav except="/books/customers" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          {acc ? <>
            <Button small icon="document-text-outline" label={t('New invoice')} onPress={() => router.push('/books/cust-invoice-new')} />
            {o.data ? <Button small kind="plain" icon="cash-outline" label={t('Money received')} onPress={() => setSheet(receiptSheet(t, lang, o.data, customers, p.customer_id, today))} /> : null}
            <Button small kind="plain" icon="add" label={t('New customer')} onPress={() => setSheet(custSheet(t, null))} />
          </> : cfo ? <Button small icon="document-text-outline" label={t('New invoice')} onPress={() => router.push('/books/cust-invoice-new')} /> : null}
          {cur.data ? <ShareCsv name={`customers-${tab}`} make={csv} /> : null}
        </View>
        <Chips<Tab> items={AR_TABS.map(([k, l]) => [k as Tab, t(l)])} value={tab} onChange={setTab} />
        {cur.isPending ? <Loading /> : cur.isError ? <Failed error={cur.error} retry={() => { void cur.refetch(); }} /> : tab === 'customers' ? (
          customers.length ? customers.map((x) => (
            <Pressable key={x.id} onPress={() => openCust(x.id)} accessibilityRole="button">
              <Card title={x.name} right={<T weight="700">{amt(x.owed_h)}</T>} bodyStyle={{ gap: 4, alignItems: 'flex-start', opacity: x.active ? 1 : 0.6 }}>
                {x.contact_name ? <T size="sm" muted>{`${x.contact_name}${x.phone ? ` · ${x.phone}` : ''}`}</T> : null}
                {x.vat_number ? <T size="sm" muted>{`${t('VAT number')} ${x.vat_number}`}</T> : null}
                <View style={[os.row, { flexWrap: 'wrap' }]}>
                  {x.open_invoices ? <Badge label={`${x.open_invoices} ${t('Open invoices')}`} tone="info" /> : null}
                  {x.overdue_h ? <Badge label={`${t('Overdue (SAR)')} ${sar(x.overdue_h)}`} tone="bad" /> : null}
                  {x.active && x.zatca_missing ? <Badge label={t('Tax details missing')} tone="warn" /> : null}
                  {x.active ? null : <Badge label={t('Not active')} tone="plain" />}
                </View>
                {acc ? <View style={os.row}><Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => setSheet(custSheet(t, x))} /></View> : null}
              </Card>
            </Pressable>
          )) : <Empty icon="business-outline" text={t('No customers yet: add the companies you invoice (catering, events, corporate meals).')} />
        ) : tab === 'invoices' ? (
          <>
            <Chips<'all' | 'open'> items={[['all', t('All')], ['open', t('Still owed')]]} value={open ? 'open' : 'all'} onChange={(v) => setOpen(v === 'open')} />
            {inv.data?.length ? inv.data.map((i) => (
              <Pressable key={i.id} onPress={() => router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(i.id) } })} accessibilityRole="button">
                <Card title={`${i.number} · ${i.customer_name}`} right={<T weight="700">{amt(i.kind === 'CREDIT' ? -i.total_h : i.total_h)}</T>} bodyStyle={{ gap: 4, opacity: i.status === 'CANCELLED' ? 0.6 : 1 }}>
                  <View style={[os.row, { flexWrap: 'wrap' }]}>
                    <T size="sm" muted>{fmtDate(i.invoice_date)}</T>
                    {i.kind === 'INVOICE' && i.due_date ? <T size="sm" weight={i.overdue ? '600' : '400'} color={i.overdue ? color.bad : color.ink3}>{`${t('Due')} ${fmtDate(i.due_date)}`}</T> : null}
                    {i.kind === 'CREDIT' ? <Badge label={t('Credit note')} tone="info" /> : null}
                    {i.status === 'CANCELLED' ? <Badge label={t('Cancelled')} tone="plain" /> : i.zatca ? <Badge label={t(ZI_WORD[i.zatca.status]?.[0] ?? i.zatca.status)} tone={ZI_WORD[i.zatca.status]?.[1] ?? 'plain'} /> : null}
                    {i.status !== 'CANCELLED' && i.zatca?.test ? <Badge label={t('Test')} tone="plain" dot={false} /> : null}
                  </View>
                  {i.open_h ? <T size="sm" weight="600">{`${t('Still owed')} ${sar(i.open_h)}`}</T> : null}
                </Card>
              </Pressable>
            )) : <Empty icon="document-text-outline" text={t('No invoices.')} />}
          </>
        ) : tab === 'receipts' ? (
          rec.data?.length ? rec.data.map((r) => (
            <Card key={r.id} title={`${r.number} · ${r.customer_name}`} right={<T weight="700">{amt(r.amount_h)}</T>} bodyStyle={{ gap: 4, opacity: r.status === 'CANCELLED' ? 0.6 : 1 }}>
              <T size="sm" muted>{`${fmtDate(r.receipt_date)} · ${accLabel({ code: r.account_code, name_en: r.account_en, name_ar: r.account_ar }, lang)}${r.reference ? ` · ${r.reference}` : ''}`}</T>
              {r.status === 'CANCELLED' ? <Badge label={t('Cancelled')} tone="plain" /> : r.amount_h - r.allocated_h - (r.refunded_h ?? 0) ? <T size="sm" muted>{`${t('Not yet set against an invoice')}: ${sar(r.amount_h - r.allocated_h - (r.refunded_h ?? 0))}`}</T> : null}
              {r.refunded_h ? <T size="sm" muted>{`${t('Money paid back')}: ${sar(r.refunded_h)}`}</T> : null}
              {cfo && r.status === 'POSTED' ? <View style={os.row}><Button small kind="plain" icon="close-outline" label={t('Cancel')} onPress={() => setSheet({
                title: t('Cancel this receipt?'), ok: t('Cancel receipt'), danger: true, done: 'Cancelled', fields: [{ name: 'reason', label: t('Reason (required)'), kind: 'long', required: true }],
                save: async (v) => { await api('POST', `/api/ar/receipts/${r.id}/cancel`, v); },
              })} /></View> : null}
            </Card>
          )) : <Empty icon="cash-outline" text={t('No money received yet.')} />
        ) : ag.data ? (
          <>
            <View style={[os.row, { flexWrap: 'wrap' }]}><T size="sm" weight="500" color={color.ink2}>{t('On')}</T><DateTimeField mode="date" label={t('On')} value={on || ag.data.date} onChange={(v) => v && setOn(v)} /></View>
            {ag.data.rows.length ? <>
              {ag.data.rows.map((r) => (
                <Pressable key={r.customer_id} onPress={() => openCust(r.customer_id)} accessibilityRole="button">
                  <Card title={r.customer_name} right={<T weight="700">{amt(r.total_h)}</T>} bodyStyle={{ gap: 2 }}>
                    {AGING.filter(([k]) => Number(r[k as keyof typeof r])).map(([k, l]) => <AmtRow key={k} label={t(l)} values={[Number(r[k as keyof typeof r])]} />)}
                    {r.unapplied_h ? <T size="sm" muted>{`${t('Money received not yet set against an invoice')}: ${sar(r.unapplied_h)}`}</T> : null}
                  </Card>
                </Pressable>
              ))}
              <Card title={t('Total')}>
                {AGING.map(([k, l]) => <AmtRow key={k} label={t(l)} values={[ag.data.totals[k] ?? 0]} />)}
                <AmtRow label={t('Total (SAR)')} values={[ag.data.totals.total_h ?? 0]} bold />
              </Card>
            </> : <Empty icon="checkmark-circle-outline" text={t('No customer owes anything.')} />}
          </>
        ) : null}
        <T size="xs" muted>{t((customers.length ? customers[0].zatca_mode : o.data?.zatca) === 'real' ? 'Each invoice goes into the books and to ZATCA by itself. Give it to the customer after ZATCA has accepted it.' : "These are the company's records and go into the books by themselves. The official e-invoice (ZATCA) comes from the e-invoicing system; keep its number on each invoice.")}</T>
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); reload(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
