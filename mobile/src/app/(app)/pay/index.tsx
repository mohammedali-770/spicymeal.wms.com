// Payment requests, native (the website's #/requests): accounts combine checked supplier invoices and send them to
// the CFO; the CFO approves and pays; payments above the limit need the administrator too.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Line } from '@/components/MaintRegUi';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Loading, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { defaultTab, overdue, prState, REQUEST_TABS, waitOwner, type PrRow } from '@/lib/pay-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function PayRequests() {
  const p = useLocalSearchParams<{ status?: string }>();
  const { t, user } = useSession();
  const role = user?.role;
  const [st, setSt] = useState(p.status ?? defaultTab(role));
  const r = useQuery({ queryKey: ['pay', 'requests', st], queryFn: () => api<PrRow[]>('GET', `/api/finance/requests?status=${encodeURIComponent(st)}`) });
  useFocusEffect(useCallback(() => { void r.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const title = t(role === 'ADMIN' ? 'Payment Approvals' : 'Payment Requests');
  const sub = role === 'ADMIN' ? 'Payments above the limit need your approval after the CFO' : role === 'CFO' ? 'Supplier payments sent by accounts for your approval' : 'Combine checked supplier invoices and send them to the CFO for payment';
  // a tab not in the list (e.g. "SUBMITTED,APPROVED" from an overview tile) still shows, as its own chip
  const tabs = REQUEST_TABS.some(([v]) => v === st) ? REQUEST_TABS : [...REQUEST_TABS, [st, 'Open'] as [string, string]];
  const list = r.data ?? [];
  const today = user?.today ?? '';
  return (
    <Screen>
      <TopBar title={title} icon="cash" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={title} sub={t(sub)} icon="cash" />
        {role === 'ACCOUNTANT' ? <Button icon="add" label={t('New payment request')} onPress={() => router.push('/pay/new')} /> : null}
        <Chips items={tabs.map(([v, l]) => [v, t(l)] as [string, string])} value={st} onChange={setSt} />
        {r.isPending ? <Loading /> : r.isError ? <Failed error={r.error} retry={() => { void r.refetch(); }} /> : list.length ? (
          <>
            {list.map((x) => {
              const [w, tone] = prState(x.status);
              return (
                <Line key={x.id} onPress={() => router.push({ pathname: '/pay/request/[id]', params: { id: String(x.id) } })}
                  title={<>{x.supplier_name}  <T size="xs" muted>{x.number}</T></>}
                  sub={[
                    `${t('{n} invoice(s)', { n: x.invoices })}`, x.due_date ? `${t('Due')} ${fmtDate(x.due_date)}${overdue(x, today) ? ` · ${t('overdue')}` : ''}` : '',
                    x.status === 'PAID' ? [x.paid_date ? fmtDate(x.paid_date) : '', x.payment_ref, x.paid_from].filter(Boolean).join(' · ') : `${t('Sent')} ${fmtDate(x.created_at.slice(0, 10))} · ${x.created_by_name}`,
                  ].filter(Boolean).join('\n')}
                  right={<>
                    <T weight="700" color={overdue(x, today) ? color.bad : undefined}>{sar(x.total_h)}</T>
                    <Badge label={t(w)} tone={tone} />
                    {waitOwner(x) ? <Badge label={t('Waiting for administrator')} tone="gold" /> : null}
                  </>} />
              );
            })}
            <View style={os.row}><T weight="700" style={{ flex: 1 }}>{t('Total')}</T><T weight="700">SAR {sar(list.reduce((a, x) => a + x.total_h, 0))}</T></View>
          </>
        ) : <Empty icon="cash-outline" text={t('No payment requests.')} />}
        <View style={{ height: space.xl }} />
      </ScrollView>
    </Screen>
  );
}
