// Sales Intelligence: one driver's days in the period (the website's driver drawer). The name is shown exactly as typed in
// LazyWait; a day opens that branch's orders for the driver.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { RefreshControl, ScrollView } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { Columns, RowList, SiCard, SiCsv } from '@/components/SiUi';
import { Loading, PageHead, Screen, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { branchName, csvSar, day, exactName, filterOf, money, num, range, siQs, type SiMeta, type SiPeriod, type SiRow } from '@/lib/si-core';
import { color } from '@/lib/theme';

export default function SiDriver() {
  const { t, lang } = useSession();
  const p = useLocalSearchParams<Record<string, string>>();
  const name = String(p.name ?? '');
  const meta = useQuery({ queryKey: ['si', 'meta'], queryFn: () => api<SiMeta>('GET', '/api/si/meta') });
  const qs = siQs(filterOf(p), { driver: name });
  const r = useQuery({ queryKey: ['si', 'driver', qs], queryFn: () => api<{ period: SiPeriod; days: SiRow[] }>('GET', `/api/si/delivery/driver?${qs}`) });
  const d = r.data;
  const days = [...new Set((d?.days ?? []).map((x) => String(x.biz_date)))];
  const brs = [...new Set((d?.days ?? []).map((x) => String(x.lw_branch)))];
  return (
    <Screen>
      <TopBar title={t('Driver')} icon="bicycle-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/si'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={exactName(name)} sub={d ? range(d.period.from, d.period.to, lang) : undefined} icon="bicycle-outline" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? <>
          <SiCard title={t('Paid orders per day')}>
            <Columns cats={days.map((x) => ({ short: x.slice(8), full: day(x, lang) }))} fmt={(v) => num(v)}
              bars={brs.map((b) => ({ name: branchName(meta.data, b, lang), values: days.map((x) => Number(d.days.find((y) => y.biz_date === x && y.lw_branch === b)?.paid ?? 0)) }))} />
          </SiCard>
          <SiCard title={t('Days')} sub={t('Tap a day for its orders.')} right={<SiCsv name="driver_days" period={d.period} rows={d.days} cols={[['Business day', (x) => String(x.biz_date)],
            ['Branch', (x) => branchName(meta.data, String(x.lw_branch), lang)], ['Paid orders', (x) => Number(x.paid)], ['Sales (SAR)', (x) => csvSar(x.v)], ['Cash collected (SAR)', (x) => csvSar(x.cash_h)]]} />}>
            <RowList rows={[...d.days].reverse()} limit={60} title={(x) => `${day(String(x.biz_date), lang)} · ${branchName(meta.data, String(x.lw_branch), lang)}`} main={(x) => money(x.v as number)}
              figures={(x) => [['Paid orders', num(x.paid as number)], ['Cash collected', money(x.cash_h as number)]]}
              onOpen={(x) => router.push({ pathname: '/si/day', params: { branch: String(x.lw_branch), date: String(x.biz_date), driver: name } })} />
          </SiCard>
        </> : null}
      </ScrollView>
    </Screen>
  );
}
