// Payments dashboard, native (the website's #/pay-dashboard): the recurring payments at a glance for a period —
// what falls due and what was paid, coming up, expected against actual, breakdowns, overdue and the next 30 days.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Failed, os } from '@/components/OrdersUi';
import { Change, FiguresCard, GroupCard, OccList, PrFilterBar, PrNav } from '@/components/PayRepUi';
import { DateRange, Stat, Stats } from '@/components/StockUi';
import { Card, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { PR_EVA, type Dashboard, type PrFilters } from '@/lib/payrep-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function PayDashboard() {
  const p = useLocalSearchParams<{ from?: string; to?: string; category_id?: string; cost_center_id?: string; payee?: string }>();
  const { t } = useSession();
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const [f, setF] = useState<PrFilters>({ category_id: p.category_id ?? '', cost_center_id: p.cost_center_id ?? '', payee: p.payee ?? '' });
  const qs = new URLSearchParams({ from, to, ...f }).toString();
  const r = useQuery({ queryKey: ['pay', 'dashboard', qs], placeholderData: keepPreviousData, queryFn: () => api<Dashboard>('GET', `/api/pay/dashboard?${qs}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  const tile = (v: number, l: string, href?: string, hot?: boolean) => {
    const s = <Stat value={sar(v)} label={l} hot={hot} />;
    return href ? <Pressable key={l} style={{ flexBasis: '45%', flexGrow: 1 }} onPress={() => router.push(href as never)}>{s}</Pressable> : <View key={l} style={{ flexBasis: '45%', flexGrow: 1 }}>{s}</View>;
  };
  return (
    <Screen>
      <TopBar title={t('Payments Dashboard')} icon="speedometer" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Payments Dashboard')} sub={d ? `${t('Recurring payments')} · ${fmtDate(d.from)} – ${fmtDate(d.to)}` : t('Recurring payments')} icon="speedometer" />
        <PrNav except="/pay/dashboard" />
        <DateRange from={from || d?.from || ''} to={to || d?.to || ''} onChange={(a, b) => { setFrom(a); setTo(b); }} />
        {d ? <PrFilterBar options={d.options} value={f} onChange={setF} /> : null}
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (() => {
          const o = d.overview;
          return (
            <>
              <Stats>
                {tile(o.week.expected_h, t('Due this week (SAR)'))}
                {tile(o.week.paid_h, t('Paid this week (SAR)'))}
                {tile(o.month.expected_h, t('Due this month (SAR)'))}
                {tile(o.month.paid_h, t('Paid this month (SAR)'))}
                {tile(o.outstanding_invoices.amount_h, `${t('Invoices still to pay (SAR)')} · ${o.outstanding_invoices.count}`, '/pay/due')}
                {tile(o.overdue.amount_h, `${t('Overdue (SAR)')} · ${o.overdue.count}`, '/pay/due?view=OVERDUE', o.overdue.count > 0)}
                {tile(o.unmatched_bank.amount_h, `${t('Bank lines still to match (SAR)')} · ${o.unmatched_bank.count}`, '/bank', o.unmatched_bank.count > 0)}
                {tile(o.commitments.monthly_h, `${t('Recurring commitments each month (SAR)')} · ${o.commitments.count}`, '/pay/recurring')}
              </Stats>
              <T size="xs" muted>{`${t('This week')}: ${fmtDate(o.week.from)} – ${fmtDate(o.week.to)} · ${t('“Due” is what the periods falling due cost; “Paid” is the money recorded on those dates.')}`}</T>
              <Card title={t('Coming up')}>
                <Stats>{d.upcoming.map((u) => <Stat key={u.days} value={sar(u.amount_h)} label={`${t('Next##days')} ${u.days} ${t('days (SAR)')} · ${u.count}`} />)}</Stats>
              </Card>
              <FiguresCard title={t('Expected and actual')} rows={PR_EVA} a={d.range} b={d.previous} labels={[t('This period'), t('The period before')]} />
              <Card bodyStyle={{ gap: 4 }}>
                <T size="xs" muted>{`${t('This period')}: ${fmtDate(d.from)} – ${fmtDate(d.to)} · ${t('The period before')}: ${fmtDate(d.previous.from)} – ${fmtDate(d.previous.to)}`}</T>
                <View style={os.row}>
                  <T size="sm" style={{ flex: 1 }}>{t('Invoiced compared with expected (SAR)')}</T>
                  {d.range.estimates ? <T size="xs" muted>{t('{n} period(s) still wait for an invoice', { n: d.range.estimates })}</T> : <Change now={d.range.invoiced_h} before={d.range.expected_h} />}
                </View>
              </Card>
              <GroupCard title="By category" rows={d.by_category} dim="category" />
              <GroupCard title="By cost center" rows={d.by_cost_center} dim="cc" />
              <GroupCard title="By who is paid" rows={d.by_payee} dim="payee" />
              <GroupCard title="Fixed and variable" rows={d.by_type} dim="type" />
              <GroupCard title="By month" rows={d.by_month} dim="month" />
              {d.by_week.length > 1 ? <GroupCard title="By week" rows={d.by_week} dim="week" /> : null}
              <Card title={`${t('Overdue')} · ${d.overdue_list.length}`} bodyStyle={{ paddingVertical: d.overdue_list.length ? 0 : undefined }}><OccList rows={d.overdue_list} empty="Nothing is overdue." /></Card>
              <Card title={`${t('Due in the next 30 days')} · ${d.upcoming_list.length}`} bodyStyle={{ paddingVertical: d.upcoming_list.length ? 0 : undefined }}><OccList rows={d.upcoming_list} empty="Nothing falls due in the next 30 days." /></Card>
            </>
          );
        })() : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
