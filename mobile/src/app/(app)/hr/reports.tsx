// HR reports, native (the website's HrReports): headcount and Saudization, people by department and workplace, and
// for HR, accounts and the CFO the staff cost by month.
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { hrPay, type Headcount, type PayCost } from '@/lib/hr-core';
import { monthName, sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function HrReports() {
  const { t, lang, user } = useSession();
  const pay = hrPay(user?.role);
  const h = useQuery({ queryKey: ['hr', 'headcount'], queryFn: () => api<Headcount>('GET', '/api/hr/reports/headcount') });
  const p = useQuery({ queryKey: ['hr', 'paycost'], enabled: pay, queryFn: () => api<PayCost>('GET', '/api/hr/reports/payroll') });
  const reload = () => { void h.refetch(); if (pay) void p.refetch(); };
  const group = (title: string, list: Headcount['by_place']) => (
    <Card title={t(title)}>
      {list.map((x) => <Line key={x.name} title={t(x.name)} right={<T size="sm">{x.people} · {t('Saudi')} {x.saudi}</T>} />)}
    </Card>
  );
  return (
    <Screen>
      <TopBar title={t('HR Reports')} icon="bar-chart" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={h.isRefetching} onRefresh={reload} tintColor={color.accent} />}>
        <PageHead title={t('HR Reports')} icon="bar-chart" />
        {h.isPending ? <Loading /> : h.isError ? <Failed error={h.error} retry={reload} /> : (
          <>
            <Stats>
              <Stat value={String(h.data.active)} label={t('Working now')} />
              <Stat value={`${h.data.saudization_pct}%`} label={t('Saudization')} />
              <Stat value={String(h.data.joiners)} label={t('Joined this month')} />
              <Stat value={String(h.data.leavers)} label={t('Left this month')} />
            </Stats>
            {group('By department', h.data.by_department)}
            {group('By workplace', h.data.by_place)}
          </>
        )}
        {pay ? (
          <Card title={t('Staff cost by month')}>
            {p.isPending ? <Loading /> : p.isError ? <Failed error={p.error} retry={reload} /> : p.data.months.length ? p.data.months.map((x) => (
              <Line key={x.month} title={monthName(x.month, lang)}
                sub={`${t('Gross')} ${sar(x.gross_h)} · ${t('Overtime')} ${sar(x.overtime_h)} · ${t('GOSI (company)')} ${sar(x.gosi_er_h)} · ${t('Net paid')} ${sar(x.net_h)}`}
                right={<T weight="700">SAR {sar(x.cost_h)}</T>} />
            )) : <T muted>{t('No approved payroll yet.')}</T>}
          </Card>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
