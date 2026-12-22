// One supplier's or customer's account in the books, native (the website's #/party): balance at the start, each line
// with its running balance, and the balance at the end. A line opens its entry.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { accLabel, amt, csvOf, sarNum, type PartyLedger } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function PartyScreen() {
  const p = useLocalSearchParams<{ party?: string; from?: string; to?: string }>();
  const { t, lang } = useSession();
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const qs = new URLSearchParams({ party: p.party ?? '', from, to }).toString();
  const r = useQuery({ queryKey: ['books', 'party', qs], placeholderData: keepPreviousData, queryFn: () => api<PartyLedger>('GET', `/api/gl/party?${qs}`) });
  const d = r.data;
  const csv = () => (d ? csvOf([t('Date'), t('Reference'), t('What'), t('Account'), t('Debit'), t('Credit'), t('Balance')],
    d.rows.map((x) => [x.d, x.ref ?? '', x.memo ?? '', accLabel(x, lang), x.amount_h > 0 ? sarNum(x.amount_h) : '', x.amount_h < 0 ? sarNum(-x.amount_h) : '', sarNum(x.balance_h)])) : '');
  return (
    <Screen>
      <TopBar title={t('Account in the books')} icon="person" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books/parties'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={d?.name ?? t('Account in the books')} sub={t('Account in the books')} icon="person" />
        {d ? <ShareCsv name={`account-${d.name}`} make={csv} /> : null}
        <DateRange from={from} to={to || d?.to || ''} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <Card>
            <AmtRow label={t('Balance at the start')} values={[d.opening_h]} bold />
            {d.rows.length ? d.rows.map((x, i) => (
              <Line key={i} onPress={() => router.push({ pathname: '/books/entry/[id]', params: { id: String(x.entry_id) } })} title={x.memo || x.ref || '—'}
                sub={[`${fmtDate(x.d)}${x.ref ? ` · ${x.ref}` : ''}`, accLabel(x, lang)].filter(Boolean).join('\n')}
                right={<><T weight="700" color={x.amount_h < 0 ? color.bad : undefined}>{`${x.amount_h > 0 ? t('Dr') : t('Cr')} ${amt(Math.abs(x.amount_h))}`}</T><T size="xs" muted>{amt(x.balance_h)}</T></>} />
            )) : <T size="sm" muted>{t('No entries in this period.')}</T>}
            <AmtRow label={t('Balance at the end')} values={[d.closing_h]} bold />
          </Card>
        ) : null}
        <T size="xs" muted>{t('A balance in brackets is owed by us; without brackets it is owed to us.')}</T>
      </ScrollView>
    </Screen>
  );
}
