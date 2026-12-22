// Due payments, native (the website's #/due-payments): every due period of the recurring payments.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { DateTimeField } from '@/components/DateTimeField';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { monthName, sar } from '@/lib/me-core';
import { catText, DUE_TABS, occState, periodText, type Occ } from '@/lib/rc-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

interface DueList { today: string; rows: Occ[]; totals: { overdue_h: number; overdue: number; week_h: number; month_h: number; open_h: number; estimates: number; requests: number } }

export default function DuePayments() {
  const p = useLocalSearchParams<{ view?: string; from?: string; to?: string }>();
  const { t, lang } = useSession();
  const [view, setView] = useState(p.view ?? 'OPEN');
  const [from, setFrom] = useState(p.from ?? '');
  const [to, setTo] = useState(p.to ?? '');
  const r = useQuery({ queryKey: ['rc', 'due', view, from, to], placeholderData: keepPreviousData, queryFn: () => api<DueList>('GET', `/api/due-payments?view=${view}&from=${from}&to=${to}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const tt = r.data?.totals;
  return (
    <Screen>
      <TopBar title={t('Due Payments')} icon="calendar" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Due Payments')} sub={r.data ? `${t('Every due period of the recurring payments')} · ${fmtDate(r.data.today)}` : t('Every due period of the recurring payments')} icon="calendar" />
        {tt ? (
          <>
            <Stats>
              <Stat value={sar(tt.overdue_h)} label={`${t('Overdue')} · ${tt.overdue}`} hot={tt.overdue > 0} />
              <Stat value={sar(tt.week_h)} label={t('Due in the next 7 days (SAR)')} />
              <Stat value={sar(tt.month_h)} label={t('Due in the next 30 days (SAR)')} />
              <Stat value={sar(tt.open_h)} label={t('All open due payments (SAR)')} />
            </Stats>
            {tt.estimates ? <Note tone="warn">{t('{n} open period(s) of variable payments still show an estimate. Record the invoice when it arrives.', { n: tt.estimates })}</Note> : null}
            {tt.requests ? <Note tone="warn">{t('{n} change request(s) are waiting for the CFO.', { n: tt.requests })}</Note> : null}
          </>
        ) : null}
        <Chips items={DUE_TABS.map(([v, l]) => [v, t(l)] as [string, string])} value={view} onChange={setView} />
        <View style={[os.row, { flexWrap: 'wrap' }]}>
          <T size="sm" color={color.ink2}>{t('Due from')}</T><DateTimeField mode="date" label={t('Due from')} value={from} onChange={setFrom} />
          <T size="sm" color={color.ink2}>{t('Due to')}</T><DateTimeField mode="date" label={t('Due to')} value={to} onChange={setTo} />
        </View>
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : r.data.rows.length ? r.data.rows.map((o) => {
          const [w, tone] = occState(o);
          return (
            <Line key={o.id} onPress={() => router.push({ pathname: '/pay/due/[id]', params: { id: String(o.id) } })}
              title={<>{o.name}  <T size="xs" muted>{periodText(o.period_key, (k) => monthName(k, lang), fmtDate)}</T></>}
              sub={[o.payee, [catText(o.category_en, o.category_ar, lang), o.cc_code].filter(Boolean).join(' · '),
                `${o.code} · ${t('Due')} ${fmtDate(o.due_date)}${o.days_overdue ? ` · ${t('{n} day(s) late', { n: o.days_overdue })}` : ''}`,
                o.paid_h ? `${t('Paid')} ${sar(o.paid_h)}` : ''].filter(Boolean).join('\n')}
              right={<>
                <T weight="700" color={o.overdue ? color.bad : undefined}>{o.cancelled || o.status === 'PAID' ? sar(o.payable_h) : sar(o.outstanding_h)}</T>
                {o.estimated ? <T size="xs" muted>{t('estimate')}</T> : null}
                <Badge label={t(w)} tone={tone} />
              </>} />
          );
        }) : <Empty icon="calendar-outline" text={t('Nothing to show.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
