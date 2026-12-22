// Production Plan, native (the website's #/plan, factory manager only): what to produce for a day from the branches'
// orders, the usual quantity for that weekday and the stock, and the raw material it needs against raw stock.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { ShareCsv } from '@/components/BooksUi';
import { DateTimeField } from '@/components/DateTimeField';
import { Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { ProdNav } from '@/components/ProdUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Button, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { csvOf } from '@/lib/books-core';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import type { Plan } from '@/lib/prod-core';
import { addDays } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

const n0 = (n: number) => Math.round(n).toLocaleString('en-US');
const dayName = (d: string, lang: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', { weekday: 'long', timeZone: 'UTC' });

export default function PlanScreen() {
  const p = useLocalSearchParams<{ date?: string }>();
  const { t, lang, user } = useSession();
  const today = user?.today ?? riyadhToday();
  const [date, setDate] = useState(p.date && p.date >= today ? p.date : addDays(today, 1));
  const r = useQuery({ queryKey: ['prod', 'plan', date], placeholderData: keepPreviousData, queryFn: () => api<Plan>('GET', `/api/factory/plan?date=${date}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const csv = () => d ? csvOf([t('Code'), t('Product'), t('Ordered, not accepted'), t('Already accepted'), t('Usual'), t('In stock'), t('To produce')],
    d.lines.map((l) => [l.item_code, l.item_name, l.ordered, l.accepted, l.usual ?? '', l.stock, l.produce])) : '';
  return (
    <Screen>
      <TopBar title={t('Production Plan')} icon="calendar" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Production Plan')} sub={t('What to produce for {day} · {date}', { day: dayName(date, lang), date: fmtDate(date) })} icon="calendar" />
        <ProdNav except="/prod/plan" />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <T size="sm" weight="500" color={color.ink2}>{t('Production day')}</T>
          <DateTimeField mode="date" label={t('Production day')} value={date} min={today} onChange={(v) => v && setDate(v < today ? today : v)} />
          <Button small kind="plain" label={t('Tomorrow')} onPress={() => setDate(addDays(today, 1))} />
          {d?.lines.length ? <ShareCsv name={`production-plan-${date}`} make={csv} /> : null}
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          {d.missing_recipes ? <Note tone="warn" action={<Button small kind="plain" label={t('Set recipes')} onPress={() => router.push('/prod/recipes')} />}>
            {t('{n} product(s) to produce have no recipe, so their raw material is not counted.', { n: d.missing_recipes })}</Note> : null}
          <Stats>
            <Stat value={n0(d.to_produce)} label={t('To produce')} hot={d.to_produce > 0} />
            <Stat value={String(d.raw.filter((x) => x.short).length)} label={t('Raw items short')} />
          </Stats>
          <T size="sm" muted>{d.based_on_days ? t('“Usual” = average of the last {n} {day}s', { n: d.based_on_days, day: dayName(date, lang) }) : t('No earlier orders for this weekday yet')}</T>
          <Card title={t('To produce: {n} units', { n: n0(d.to_produce) })} bodyStyle={{ gap: 0 }}>
            {d.lines.length ? d.lines.map((l) => (
              <View key={l.id} style={[os.line, { opacity: l.produce ? 1 : 0.6, alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <ItemName name={l.item_name} ar={l.item_name_ar} code={l.item_code} />
                  <T size="xs" muted>{[`${t('Ordered, not accepted')}: ${l.ordered || '—'}`, l.ordered_earlier ? t('incl. {n} from earlier days', { n: n0(l.ordered_earlier) }) : '', `${t('Already accepted')}: ${l.accepted || '—'}`, `${t('Usual')}: ${l.usual == null ? '—' : n0(l.usual)}`].filter(Boolean).join(' · ')}</T>
                  <T size="xs" color={l.stock < 0 ? color.bad : color.ink3}>{`${t('In stock')}: ${n0(l.stock)}`}</T>
                  {l.produce && !l.has_recipe ? <Badge label={t('No recipe')} tone="warn" /> : null}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T size="lg" weight="700" color={l.produce ? color.accent : color.ink3}>{l.produce ? n0(l.produce) : '—'}</T>
                  <T size="xs" muted>{t('To produce')}</T>
                </View>
              </View>
            )) : <Empty icon="calendar-outline" text={t('Nothing to produce for this day yet.')} />}
          </Card>
          <Card title={t('Raw material needed')} bodyStyle={{ gap: 0 }}>
            {d.raw.length ? d.raw.map((x) => (
              <View key={x.item_id} style={[os.line, { alignItems: 'flex-start' }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <ItemName name={x.item_name} ar={x.item_name_ar} code={x.item_code} />
                  <T size="xs" muted>{`${t('Needed')}: ${n0(x.needed)} · ${t('In stock')}: ${n0(x.stock)}`}</T>
                </View>
                {x.short ? <Badge label={`${t('Short')} ${n0(x.short)}`} tone="bad" /> : <Badge label={t('Enough')} tone="ok" />}
              </View>
            )) : <T muted>{t('No raw material needed.')}</T>}
          </Card>
          <T size="xs" muted>{t('To produce = orders from earlier days not yet accepted + the larger of (orders for this day) and (the usual quantity for this weekday less what is already accepted), less what is in stock. Stock already has accepted orders taken out.')}</T>
          <Button icon="cut-outline" label={t('Record production')} onPress={() => router.push('/prod')} />
        </> : null}
      </ScrollView>
    </Screen>
  );
}
