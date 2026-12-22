// Supplier & Customer Balances, native (the website's #/parties): what we owe each supplier and what each customer owes
// us on a date, from the books. A name opens its account.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ResultsNav, ShareCsv } from '@/components/BooksUi';
import { DateTimeField } from '@/components/DateTimeField';
import { Line } from '@/components/MaintRegUi';
import { Chips, Failed, os } from '@/components/OrdersUi';
import { SearchBox } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, csvOf, sarNum, type Parties } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

type Side = 'suppliers' | 'customers';
export default function PartiesScreen() {
  const p = useLocalSearchParams<{ date?: string }>();
  const { t } = useSession();
  const [date, setDate] = useState(p.date ?? '');
  const [side, setSide] = useState<Side>('suppliers');
  const [q, setQ] = useState('');
  const r = useQuery({ queryKey: ['books', 'parties', date], placeholderData: keepPreviousData, queryFn: () => api<Parties>('GET', `/api/gl/parties?date=${date}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const us = side === 'suppliers';
  const list = d ? d[side].filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase())) : [];
  const total = list.reduce((s, x) => s + (us ? -x.net_h : x.net_h), 0);
  const csv = () => (d ? csvOf([t('Name'), t('We owe (SAR)'), t('They owe (SAR)')], [...d.suppliers.map((x) => [x.name, sarNum(-x.net_h), '']), ...d.customers.map((x) => [x.name, '', sarNum(x.net_h)])]) : '');
  return (
    <Screen>
      <TopBar title={t('Supplier & Customer Balances')} icon="people" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Supplier & Customer Balances')} sub={d ? `${t('From the books, on')} ${fmtDate(d.date)}` : undefined} icon="people" />
        <ResultsNav except="/books/parties" />
        {d ? <ShareCsv name={`balances-${d.date}`} make={csv} /> : null}
        <View style={[os.row, { flexWrap: 'wrap' }]}><T size="sm" weight="500" color={color.ink2}>{t('On')}</T><DateTimeField mode="date" label={t('On')} value={date || d?.date || ''} onChange={(v) => v && setDate(v)} /></View>
        <Chips<Side> items={[['suppliers', `${t('Suppliers and others we pay')}${d ? ` · ${d.suppliers.length}` : ''}`], ['customers', `${t('Customers')}${d ? ` · ${d.customers.length}` : ''}`]]} value={side} onChange={setSide} />
        <SearchBox value={q} onChange={setQ} placeholder={t('Search')} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <Card title={`${t(us ? 'We owe (SAR)' : 'They owe (SAR)')} · ${amt(total)}`} bodyStyle={{ paddingVertical: list.length ? 0 : undefined }}>
            {list.length ? list.map((x) => (
              <Line key={x.party} title={x.name} onPress={() => router.push({ pathname: '/books/party', params: { party: x.party } })} right={<T weight="700">{amt(us ? -x.net_h : x.net_h)}</T>} />
            )) : <T size="sm" muted>{t('Nothing owed.')}</T>}
          </Card>
        ) : null}
        <T size="xs" muted>{t('Supplier deliveries add to what we owe at the invoice price; VAT is added when the payment request is made; payments take it off.')}</T>
      </ScrollView>
    </Screen>
  );
}
