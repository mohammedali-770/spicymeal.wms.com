// A customer's statement of account, native (the website's #/customers/:id): the balance brought forward, each
// invoice, credit note and payment with the running balance, and what is owed now. Accounts write a new invoice,
// record money received or change the customer.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, custSheet, receiptSheet, ShareCsv } from '@/components/BooksUi';
import { FormSheet, type SheetSpec } from '@/components/FormSheet';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, csvOf, sarNum, ST_KIND, type Customer, type Options, type Statement } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function CustomerStatementScreen() {
  const p = useLocalSearchParams<{ id: string; from?: string; to?: string }>();
  const { t, lang, user } = useSession();
  const acc = user?.role === 'ACCOUNTANT';
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const [sheet, setSheet] = useState<SheetSpec | null>(null);
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['books', 'ar', 'statement', p.id, qs], placeholderData: keepPreviousData, queryFn: () => api<Statement>('GET', `/api/ar/customers/${p.id}/statement?${qs}`) });
  const cs = useQuery({ queryKey: ['books', 'ar', 'customers'], enabled: acc, queryFn: () => api<Customer[]>('GET', '/api/ar/customers') });
  const o = useQuery({ queryKey: ['books', 'options'], enabled: acc, queryFn: () => api<Options>('GET', '/api/gl/options') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const s = r.data, c = s?.customer;
  const csv = () => (s ? csvOf([t('Date'), t('Reference'), t('What'), t('Charged'), t('Paid or credited'), t('Balance')],
    [['', '', t('Balance brought forward'), '', '', sarNum(s.opening_h)], ...s.moves.map((m) => [m.date, m.ref, t(ST_KIND[m.kind] ?? m.kind), m.amount_h > 0 ? sarNum(m.amount_h) : '', m.amount_h < 0 ? sarNum(-m.amount_h) : '', sarNum(m.balance_h)])]) : '');
  return (
    <Screen>
      <TopBar title={c?.name ?? t('Statement of account')} icon="business" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/customers'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : s && c ? (
          <>
            <PageHead title={c.name} sub={`${t('Statement of account')} · ${s.from ? `${fmtDate(s.from)} – ` : ''}${fmtDate(s.to)}`} icon="business" />
            <View style={[os.row, { flexWrap: 'wrap' }]}>
              {acc ? <>
                <Button small icon="document-text-outline" label={t('New invoice')} onPress={() => router.push({ pathname: '/books/cust-invoice-new', params: { customer_id: String(c.id) } })} />
                {o.data && cs.data ? <Button small kind="plain" icon="cash-outline" label={t('Money received')} onPress={() => setSheet(receiptSheet(t, lang, o.data, cs.data, String(c.id), today))} /> : null}
                <Button small kind="plain" icon="create-outline" label={t('Edit')} onPress={() => setSheet(custSheet(t, cs.data?.find((x) => x.id === c.id) ?? c))} />
              </> : user?.role === 'CFO' ? <Button small icon="document-text-outline" label={t('New invoice')} onPress={() => router.push({ pathname: '/books/cust-invoice-new', params: { customer_id: String(c.id) } })} /> : null}
              <ShareCsv name={`statement-${c.name}`} make={csv} />
            </View>
            <DateRange from={from || s.from || ''} to={to || s.to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
            {c.vat_number || c.address ? <Card bodyStyle={{ gap: 2, alignItems: 'flex-start' }}>
              {c.vat_number ? <T size="sm">{`${t('VAT number')} ${c.vat_number}`}</T> : null}
              {c.address ? <T size="sm" muted>{c.address}</T> : null}
            </Card> : null}
            <Card bodyStyle={{ paddingVertical: 0 }}>
              <View style={{ paddingVertical: space.sm }}><AmtRow label={t('Balance brought forward')} values={[s.opening_h]} bold /></View>
              {s.moves.map((m) => (
                <Line key={`${m.kind}${m.id}`} onPress={m.kind === 'RECEIPT' || m.kind === 'REFUND' ? undefined : () => router.push({ pathname: '/books/cust-invoice/[id]', params: { id: String(m.id) } })}
                  title={`${t(ST_KIND[m.kind] ?? m.kind)} · ${m.ref}`} sub={[fmtDate(m.date), m.einvoice_no, m.reference].filter(Boolean).join(' · ')}
                  right={<View style={{ alignItems: 'flex-end' }}><T weight="700" color={m.amount_h < 0 ? color.ok : color.ink}>{amt(m.amount_h)}</T><T size="xs" muted>{amt(m.balance_h)}</T></View>} />
              ))}
              <View style={{ paddingVertical: space.sm }}><AmtRow label={t('Balance owed')} values={[s.closing_h]} bold /></View>
            </Card>
          </>
        ) : null}
      </ScrollView>
      <FormSheet spec={sheet} onClose={() => setSheet(null)} onDone={(msg) => { setSheet(null); void r.refetch(); void cs.refetch(); Alert.alert(t(msg)); }} />
    </Screen>
  );
}
