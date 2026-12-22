// Factory Yield, native (the website's finance #/yield, Accounts and CFO): what the factory produced from the raw
// chicken it used in a period, with the value at cost of each side and each batch.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { AmtRow, ShareCsv } from '@/components/BooksUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { BatchLine, ProdNav } from '@/components/ProdUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf, sarNum } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { sar } from '@/lib/me-core';
import type { FactoryYield } from '@/lib/prod-core';
import { addDays } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const n0 = (n: number) => Math.round(n).toLocaleString('en-US');

export default function FactoryYieldScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || addDays(today, -30));
  const [to, setTo] = useState(p.to || today);
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['prod', 'yield', qs], placeholderData: keepPreviousData, queryFn: () => api<FactoryYield>('GET', `/api/finance/yield?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data, T0 = d?.totals;
  const csv = () => d ? csvOf([t('Direction'), t('Code'), t('Item'), t('Quantity'), t('Per raw unit'), t('Value')], [
    ...d.outputs.map((i) => [t('Produced'), i.item_code, i.item_name, i.quantity, i.per_raw_unit ?? '', sarNum(i.value_h)]),
    ...d.inputs.map((i) => [t('Used'), i.item_code, i.item_name, i.quantity, '', sarNum(i.value_h)])]) : '';
  return (
    <Screen>
      <TopBar title={t('Factory Yield')} icon="stats-chart" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Factory Yield')} sub={t('What the factory produced from the raw chicken it used')} icon="stats-chart" />
        <ProdNav except="/prod/yield" />
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d && T0 ? <>
          <Stats>
            <Stat value={String(d.batches.length)} label={t('Batches')} />
            <Stat value={n0(T0.used)} label={t('Raw used')} />
            <Stat value={n0(T0.produced)} label={t('Produced')} />
            <Stat value={T0.per_raw_unit == null ? '—' : String(T0.per_raw_unit)} label={t('Produced per raw unit')} hot />
            <Stat value={sar(T0.input_value_h)} label={t('Raw cost')} />
            <Stat value={sar(T0.output_value_h)} label={t('Output at cost')} />
          </Stats>
          {d.batches.length ? <View style={os.row}><ShareCsv name={`factory-yield-${d.from}-to-${d.to}`} make={csv} /></View> : null}
          <Card title={t('Used')} bodyStyle={{ gap: 2 }}>
            {d.inputs.length ? d.inputs.map((i) => <AmtRow key={i.item_code} label={`${i.item_code} ${i.item_name} · ${n0(i.quantity)}`} values={[i.value_h]} />) : <T muted>{t('No production.')}</T>}
          </Card>
          <Card title={t('Produced')} bodyStyle={{ gap: 2 }}>
            {d.outputs.length ? d.outputs.map((i) => <AmtRow key={i.item_code} label={`${i.item_code} ${i.item_name} · ${n0(i.quantity)}`} sub={i.per_raw_unit == null ? undefined : `${t('Per raw unit')} ${i.per_raw_unit}`} values={[i.value_h]} />) : <T muted>—</T>}
          </Card>
          {d.batches.length ? d.batches.map((b) => (
            <Card key={b.id} title={`#${b.id} · ${fmtDate(b.production_date)}`} right={<T weight="700">{b.per_unit == null ? '—' : `${b.per_unit} / ${t('raw unit')}`}</T>} bodyStyle={{ gap: 3 }}>
              {b.lines.map((l, k) => <BatchLine key={k} name={`${l.item_code} ${l.item_name}`} qty={l.quantity} sign={l.direction < 0 ? -1 : 1} />)}
              <T size="xs" muted>{[b.notes, b.created_by_name].filter(Boolean).join(' · ')}</T>
            </Card>
          )) : <Empty icon="stats-chart-outline" text={t('No batches.')} />}
        </> : null}
      </ScrollView>
    </Screen>
  );
}
