// Yield Check, native (the website's #/yield-check): each production batch compared with its recipes, the raw material
// used against what the recipes expect over the period, and yield by weight where kg were entered.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { BatchLine, ProdNav } from '@/components/ProdUi';
import { DateRange } from '@/components/StockUi';
import { Badge, Button, Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { isFactoryMgr, kg, q3, signedPct, type YieldCheck } from '@/lib/prod-core';
import { addDays } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function YieldCheckScreen() {
  const p = useLocalSearchParams<{ from?: string; to?: string }>();
  const { t, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [from, setFrom] = useState(p.from || addDays(today, -30));
  const [to, setTo] = useState(p.to || today);
  const qs = new URLSearchParams({ from, to }).toString();
  const r = useQuery({ queryKey: ['prod', 'yield-check', qs], placeholderData: keepPreviousData, queryFn: () => api<YieldCheck>('GET', `/api/factory/yield-check?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data, fac = isFactoryMgr(user);
  const csv = () => d ? csvOf([t('Date'), t('Batch'), t('Item'), t('Used'), t('Recipe expects'), t('Difference'), '%'],
    d.batches.flatMap((b) => b.inputs.map((x) => [b.production_date, b.id, `${x.item_code} ${x.item_name}`, x.used, x.expected ?? '', x.difference ?? '', x.difference_pct ?? '']))) : '';
  return (
    <Screen>
      <TopBar title={t('Yield Check')} icon="checkmark-done" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Yield Check')} sub={t('Each production batch compared with its recipes')} icon="checkmark-done" />
        <ProdNav except="/prod/yield-check" />
        <DateRange from={from} to={to} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <View style={[os.row, { flexWrap: 'wrap' }]}>
            {d.flagged ? <Badge label={t('{n} batch(es) used more than {p}% over the recipe', { n: d.flagged, p: d.tolerance_pct })} tone="bad" />
              : <Badge label={t('All batches within the recipe')} tone="ok" />}
            {d.batches.length ? <ShareCsv name={`yield-check-${from}-${to}`} make={csv} /> : null}
          </View>
          <Card title={t('Raw material: used against recipe')} right={d.yield_pct != null ? <T size="xs" muted>{`${t('Yield by weight')} ${d.yield_pct}%`}</T> : undefined} bodyStyle={{ gap: 0 }}>
            {d.totals.length ? d.totals.map((x) => (
              <View key={x.item_code} style={[os.line, { alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="600">{`${x.item_code} ${x.item_name}`}</T>
                  <T size="xs" muted>{`${t('Used')}: ${x.used} · ${t('Recipe expects')}: ${q3(x.expected)} · ${t('Difference')}: ${x.difference > 0 ? '+' : ''}${q3(x.difference)}`}</T>
                </View>
                <T weight="700" color={x.difference_pct != null && x.difference_pct > d.tolerance_pct ? color.bad : color.ink}>{signedPct(x.difference_pct)}</T>
              </View>
            )) : <T muted>{t('No batch with a recipe in this period. Set recipes first.')}</T>}
          </Card>
          {d.batches.length ? d.batches.map((b) => (
            <Card key={b.id} title={`#${b.id} · ${fmtDate(b.production_date)}`} edge={b.over ? color.bad : undefined}
              right={b.over ? <Badge label={t('{p} over', { p: signedPct(b.worst_pct) })} tone="bad" /> : b.worst_pct == null ? <Badge label={t('No recipe')} tone="plain" /> : <Badge label={t('Within the recipe')} tone="ok" />}
              bodyStyle={{ gap: 4 }}>
              {b.notes ? <T size="sm" muted>{b.notes}</T> : null}
              <T size="xs" weight="700" color={color.ink2}>{t('Produced')}</T>
              {b.outputs.map((o) => <BatchLine key={o.item_id} name={o.item_name} qty={o.quantity} sign={0} weightG={o.weight_g} />)}
              <T size="xs" weight="700" color={color.ink2}>{t('Used · recipe expects')}</T>
              {b.inputs.length ? b.inputs.map((x) => (
                <View key={x.item_id} style={[os.row, { gap: 6 }]}>
                  <T size="sm" style={{ flex: 1 }}>{x.item_name}</T>
                  <T size="sm" weight="700">{String(x.used)}</T>
                  {x.weight_g ? <T size="xs" muted>{`${kg(x.weight_g)} kg`}</T> : null}
                  <T size="xs" color={x.difference_pct != null && x.difference_pct > d.tolerance_pct ? color.bad : color.ink3}>
                    {x.expected == null ? t('no recipe') : `${q3(x.expected)} (${signedPct(x.difference_pct)})`}</T>
                </View>
              )) : <T size="sm" muted>—</T>}
              {b.yield_pct != null ? <T size="sm">{`${t('Yield by weight')}: ${b.yield_pct}%`}</T> : null}
              {b.products_without_recipe && b.worst_pct != null ? <T size="xs" muted>{t('some products have no recipe')}</T> : null}
              <View style={os.row}>
                <T size="xs" muted style={{ flex: 1 }}>{b.created_by_name}</T>
                {fac ? <Button small kind="plain" icon="barcode-outline" label={t('Labels')} onPress={() => router.push({ pathname: '/prod/labels/[id]', params: { id: String(b.id) } })} /> : null}
              </View>
            </Card>
          )) : <Empty icon="checkmark-done-outline" text={t('No production in this period.')} />}
          <T size="xs" muted>{t('A batch is flagged when it used more than {p}% above what its recipes expect. Yield by weight = kg produced ÷ kg of raw material, when both were entered.', { p: d.tolerance_pct })}</T>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
