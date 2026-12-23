// All Branches, native (the website's #/summary): the value at cost of what each branch was sent (accepted quantities)
// from the warehouse and the factory in a period, less what came back. A branch opens its statement for the month.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { FinStockNav } from '@/components/FinStockUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf, firstOfMonth, monthEnd, sarNum } from '@/lib/books-core';
import type { Summary } from '@/lib/finstock-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { monthName, prevMonth, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function AllBranchesScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || firstOfMonth(today));
  const [to, setTo] = useState(p.to || today);
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['finstock', 'summary', qs], placeholderData: keepPreviousData, queryFn: () => api<Summary>('GET', `/api/finance/summary?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data, month = from.slice(0, 7), last = prevMonth(today.slice(0, 7));
  const rows = d ? [...d.branches].sort((a, b) => b.total_value_h - a.total_value_h) : [];
  const csv = () => csvOf([t('Branch'), t('WH orders'), t('WH qty'), t('WH value'), t('Factory orders'), t('Factory qty'), t('Factory value'), t('Returned'), t('Total')],
    rows.map((b) => [b.branch_name, b.wh_orders, b.wh_qty, sarNum(b.wh_value_h), b.fac_orders, b.fac_qty, sarNum(b.fac_value_h), sarNum(-b.returned_value_h || 0), sarNum(b.total_value_h)]));
  return (
    <Screen>
      <TopBar title={t('All Branches')} icon="grid" onBack={() => (router.canGoBack() ? router.back() : router.replace('/books'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('All Branches')} sub={`${t('Value of accepted quantities by branch')} · ${fmtDate(from)} – ${fmtDate(to)}`} icon="grid" />
        <FinStockNav except="/books/stock-summary" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <Button small kind="plain" label={t('This month')} onPress={() => { setFrom(firstOfMonth(today)); setTo(today); }} />
          <Button small kind="plain" label={t('Last month')} onPress={() => { setFrom(`${last}-01`); setTo(monthEnd(last)); }} />
          {rows.length ? <ShareCsv name={`branches-${from}-${to}`} make={csv} /> : null}
        </View>
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {d.missing_costs ? <Note tone="warn" action={<Button small kind="plain" label={t('Set item costs')} onPress={() => router.push({ pathname: '/books/costs', params: { missing: '1' } })} />}>
            {t('{n} accepted line(s) have no cost price for their date, so they count as 0.', { n: d.missing_costs })}</Note> : null}
          <Stats>
            <Stat value={sar(d.totals.wh_value_h)} label={t('Warehouse')} />
            <Stat value={sar(d.totals.fac_value_h)} label={t('Factory')} />
            <Stat value={sar(d.totals.total_value_h)} label={t('Total SAR')} />
            <Stat value={String(d.totals.wh_orders + d.totals.fac_orders)} label={t('Orders')} />
          </Stats>
          {rows.some((b) => b.total_value_h || b.wh_orders || b.fac_orders) ? rows.map((b) => (
            <Pressable key={b.branch_id} onPress={() => router.push({ pathname: '/books/statement', params: { branch_id: String(b.branch_id), month } })} accessibilityRole="button">
              <Card title={b.branch_name} right={<T weight="700">{sar(b.total_value_h)}</T>} bodyStyle={{ gap: 2, opacity: b.total_value_h ? 1 : 0.6 }}>
                {b.wh_orders ? <AmtRow label={`${t('Warehouse')} · ${b.wh_orders} ${t('Orders')} · ${b.wh_qty} ${t('Units')}`} values={[b.wh_value_h]} /> : null}
                {b.fac_orders ? <AmtRow label={`${t('Factory')} · ${b.fac_orders} ${t('Orders')} · ${b.fac_qty} ${t('Units')}`} values={[b.fac_value_h]} /> : null}
                {b.returned_qty ? <AmtRow label={t('Returned')} values={[-b.returned_value_h || 0]} /> : null}
              </Card>
            </Pressable>
          )) : <Empty icon="grid-outline" text={t('No accepted orders in this period.')} />}
          <T size="xs" muted>{t('Tap a branch to open its statement for {month}.', { month: monthName(month, lang) })}</T>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
