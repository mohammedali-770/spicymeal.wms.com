// Cash Flow, native (the website's #/cash-flow): cash and bank at the start, where the money came from and went (by
// running the business, equipment and assets, owners and loans), at the end, and each bank and cash account.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, BooksNav, RefreshBooks, SalesNote, ShareCsv } from '@/components/BooksUi';
import { Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, CF_GROUP, csvOf, firstOfMonth, sarNum, type CashFlow } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function CashFlowScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['books', 'cf', qs], placeholderData: keepPreviousData, queryFn: () => api<CashFlow>('GET', `/api/gl/cash-flow?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const csv = () => (d ? csvOf(['', 'SAR'], [[t('Cash and bank at the start'), sarNum(d.opening_h)], ...(d.opening_entries_h ? [[t('Opening balances entered in the period'), sarNum(d.opening_entries_h)]] : []),
    ...d.groups.flatMap((g) => [...g.rows.map((x) => [`${t(CF_GROUP[g.key])} — ${t(x.label)}`, sarNum(x.amount_h)]), [`${t(CF_GROUP[g.key])} — ${t('Net')}`, sarNum(g.total_h)]]),
    [t('Net change in cash'), sarNum(d.net_h)], [t('Cash and bank at the end'), sarNum(d.closing_h)]]) : '');
  return (
    <Screen>
      <TopBar title={t('Cash Flow')} icon="cash" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Cash Flow')} sub={`${t('Where the money came from and went')} · ${fmtDate(from)} – ${fmtDate(to)}`} icon="cash" />
        <BooksNav except="/books/cash-flow" />
        <View style={[os.row, { flexWrap: 'wrap' }]}><RefreshBooks />{d ? <ShareCsv name={`cash-flow-${from}-${to}`} make={csv} /> : null}</View>
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            <SalesNote on />
            <Card>
              <AmtRow label={t('Cash and bank at the start')} values={[d.opening_h]} bold />
              {d.opening_entries_h ? <AmtRow label={t('Opening balances entered in the period')} values={[d.opening_entries_h]} /> : null}
            </Card>
            {d.groups.map((g) => (
              <Card key={g.key} title={t(CF_GROUP[g.key] ?? g.key)}>
                {g.rows.length ? g.rows.map((x) => <AmtRow key={x.key} label={t(x.label)} values={[x.amount_h]} />) : <T size="sm" muted>{t('Nothing')}</T>}
                <AmtRow label={t('Net')} values={[g.total_h]} bold />
              </Card>
            ))}
            <Card>
              <AmtRow label={t('Net change in cash')} values={[d.net_h]} bold />
              <AmtRow label={t('Cash and bank at the end')} values={[d.closing_h]} bold />
            </Card>
            {d.check_h ? <Note tone="bad">{t('The cash flow does not add up. Bring the books up to date.')}</Note> : null}
            <Card title={t('Each bank and cash account')}>
              {d.accounts.length ? d.accounts.map((a, i) => <AmtRow key={i} acc={a} from={from} to={to} values={[a.closing_h]} sub={`${t('At the start (SAR)')}: ${amt(a.opening_h)} · ${t('Change (SAR)')}: ${amt(a.closing_h - a.opening_h)}`} />)
                : <T size="sm" muted>{t('No bank or cash movements yet.')}</T>}
            </Card>
            <T size="xs" muted>{`${t('Worked out from every movement of the bank, cash and petty cash accounts, by what was on the other side.')} ${t('“Payments not yet tied to a bank account” counts as cash until it is tied to its bank in Books Settings.')}`}</T>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
