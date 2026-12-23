// Expense alerts, native (the website's #/pay-alerts): things in the recurring payments that deserve a look — some
// certain from the records, some only unusual next to their own history.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { PrNav } from '@/components/PayRepUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { monthName, sar } from '@/lib/me-core';
import { alertWhy, PR_ALERT, type Alert } from '@/lib/payrep-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

interface Alerts { today: string; alerts: Alert[]; facts: number; possible: number; rules: { jump_pct: number; jump_min_h: number; cc_pct: number; cc_min_h: number } }

export default function PayAlerts() {
  const { t, lang } = useSession();
  const r = useQuery({ queryKey: ['pay', 'alerts'], queryFn: () => api<Alerts>('GET', '/api/pay/alerts') });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const d = r.data;
  return (
    <Screen>
      <TopBar title={t('Expense Alerts')} icon="alert-circle" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Expense Alerts')} sub={t('Things in the recurring payments that deserve a look')} icon="alert-circle" />
        <PrNav except="/pay/alerts" />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : d ? (
          <>
            <Stats><Stat value={String(d.facts)} label={t('From the records')} hot={d.facts > 0} /><Stat value={String(d.possible)} label={t('Worth a look')} /></Stats>
            <Note>{`${t('How to read this.')} ${t('“From the records” is something the system knows for certain, such as a payment that is late. “Worth a look” is an amount that is unusual next to its own history. Unusual does not mean wrong — it only means someone should check.')}`}</Note>
            {d.alerts.length ? (
              <Card bodyStyle={{ paddingVertical: 0 }}>
                {d.alerts.map((a, i) => (
                  <Line key={i} onPress={a.occurrence_id ? () => router.push({ pathname: '/pay/due/[id]', params: { id: String(a.occurrence_id) } }) : undefined}
                    title={t(PR_ALERT[a.kind] ?? a.kind)}
                    sub={[a.occurrence_id ? `${a.name} · ${a.code}` : monthName(a.month ?? '', lang), [a.payee, a.cost_centers, fmtDate(a.date)].filter(Boolean).join(' · '), alertWhy(a, t, sar)].filter(Boolean).join('\n')}
                    right={<>
                      {a.diff_h == null ? null : <T weight="700">{`${a.diff_h > 0 ? '+' : '−'}${sar(Math.abs(a.diff_h))}`}</T>}
                      <Badge label={t(a.certainty === 'FACT' ? 'From the records' : 'Worth a look')} tone={a.certainty === 'FACT' ? 'gold' : 'plain'} />
                    </>} />
                ))}
              </Card>
            ) : <Empty icon="checkmark-circle-outline" text={t('Nothing to report.')} />}
            <T size="xs" muted>{`${t('“Higher than usual” means at least')} ${d.rules.jump_pct}% ${t('and')} SAR ${sar(d.rules.jump_min_h)} ${t('above the average of the earlier invoiced periods of the same payment. For a cost center: at least')} ${d.rules.cc_pct}% ${t('and')} SAR ${sar(d.rules.cc_min_h)} ${t('above its average of the last three months.')}`}</T>
          </>
        ) : null}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
