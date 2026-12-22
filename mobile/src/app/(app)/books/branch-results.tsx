// Branch Results, native (the website's #/branch-results): what each branch costs for a period, from the books (food
// sent, shelf stock change, waste, short deliveries, maintenance, depreciation, other), its sales, result and food
// cost. A branch opens its Profit & Loss.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ResultsNav, SalesNote, ShareCsv } from '@/components/BooksUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { amt, BR_COSTS, csvOf, firstOfMonth, sarNum, type BranchResults } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function BranchResultsScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['books', 'branches', qs], placeholderData: keepPreviousData, queryFn: () => api<BranchResults>('GET', `/api/gl/branches?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const name = (x: BranchResults['rows'][number]) => x.branch_name || t('Head office and not by branch');
  const rows = d ? [...d.rows].sort((a, b) => b.total_cost_h - a.total_cost_h) : [];
  const max = Math.max(1, ...rows.map((x) => x.total_cost_h));
  const tot = (k: string) => rows.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const csv = () => csvOf([t('Branch'), t('Sales'), ...BR_COSTS.map(([, l]) => t(l)), t('Total costs'), t('Result'), t('Food cost %')],
    rows.map((x) => [name(x), sarNum(x.sales_h), ...BR_COSTS.map(([k]) => sarNum(Number(x[k]) || 0)), sarNum(x.total_cost_h), sarNum(x.result_h), x.food_cost_pct ?? '']));
  return (
    <Screen>
      <TopBar title={t('Branch Results')} icon="grid" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Branch Results')} sub={`${t('What each branch costs, from the books')} · ${fmtDate(from)} – ${fmtDate(to)}`} icon="grid" />
        <ResultsNav except="/books/branch-results" />
        {d?.rows.length ? <ShareCsv name={`branch-results-${from}-${to}`} make={csv} /> : null}
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (rows.length ? (
          <>
            <SalesNote on={d.sales_link} />
            {rows.map((x) => (
              <Pressable key={String(x.branch_id)} onPress={() => router.push({ pathname: '/books/profit-loss', params: { from, to, branch_id: x.branch_id ? String(x.branch_id) : 'none' } })} accessibilityRole="button">
                <Card title={name(x)} right={<T weight="700">{amt(x.total_cost_h)}</T>} bodyStyle={{ gap: 6 }}>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: color.line, overflow: 'hidden' }}><View style={{ width: `${Math.max(2, Math.round((x.total_cost_h * 100) / max))}%`, height: 6, backgroundColor: color.accent }} /></View>
                  {x.sales_h ? <AmtRow label={t('Sales')} values={[x.sales_h]} /> : null}
                  {BR_COSTS.filter(([k]) => Number(x[k])).map(([k, l]) => <AmtRow key={k} label={t(l)} values={[Number(x[k])]} />)}
                  <AmtRow label={t('Result')} values={[x.result_h]} bold />
                  {x.food_cost_pct != null ? <T size="sm" muted>{`${t('Food cost %')}: ${x.food_cost_pct}%`}</T> : null}
                </Card>
              </Pressable>
            ))}
            <Card title={t('Total')}>
              <AmtRow label={t('Sales')} values={[tot('sales_h')]} />
              <AmtRow label={t('Total costs')} values={[tot('total_cost_h')]} />
              <AmtRow label={t('Result')} values={[tot('result_h')]} bold />
            </Card>
            <T size="xs" muted>{t("“Food sent” is the cost of what the warehouse and factory accepted for the branch; “Shelf stock change” comes from the branch's month-end count. Food cost % shows once sales are in the books.")}</T>
          </>
        ) : <Empty icon="grid-outline" text={t('Nothing booked in this period.')} />) : null}
      </ScrollView>
    </Screen>
  );
}
