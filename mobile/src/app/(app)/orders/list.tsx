// Orders list. Branch: "My Orders" (requested, accepted and received, Receive on what is on its way).
// Warehouse or factory manager: "Daily Orders" with the website's date, branch and status filters, and the
// branches that have not ordered for the chosen day.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Choose } from '@/components/Choose';
import { DateTimeField } from '@/components/DateTimeField';
import { Empty, Failed, OrderCard, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { riyadhToday } from '@/lib/inbox-core';
import { ORDER_FILTERS, ordersQuery, type OrderRow } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, radius, space } from '@/lib/theme';

export default function OrdersList() {
  const { t, user } = useSession();
  void t;
  return user?.role === 'BRANCH' ? <BranchOrders /> : <ManagerOrders />;
}

function BranchOrders() {
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const q = useQuery({ queryKey: ['orders', 'mine'], queryFn: () => api<OrderRow[]>('GET', '/api/orders') });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen>
      <TopBar title={t('My Orders')} icon="list" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
        <FlatList
          data={q.data} keyExtractor={(o) => String(o.id)}
          ListHeaderComponent={<T muted style={{ marginBottom: space.xs }}>{t('Requested, accepted and received quantities')}</T>}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}
          renderItem={({ item: o }) => (
            <OrderCard o={o} right={o.status === 'DISPATCHED'
              ? <Button small label={t('Receive')} icon="checkmark-done" onPress={() => router.push({ pathname: '/orders/receive/[id]', params: { id: String(o.id) } })} />
              : undefined} />
          )}
          ListEmptyComponent={<Empty icon="list-outline" text={t('No orders yet.')} />}
        />
      )}
    </Screen>
  );
}

function ManagerOrders() {
  const p = useLocalSearchParams<{ date?: string; status?: string; diff?: string; branch_id?: string }>();
  const { t, user } = useSession();
  const insets = useSafeAreaInsets();
  const today = user?.today ?? riyadhToday();
  const [date, setDate] = useState(p.date ?? (p.status ? 'all' : today));
  const [status, setStatus] = useState(p.diff ? `${p.status ?? ''}|diff` : p.status ?? '');
  const [branch, setBranch] = useState(p.branch_id ?? '');
  const [st, diff] = status.split('|');
  const f = { date, branch_id: branch, status: st, diff: diff ? '1' : '' };
  const q = useQuery({ queryKey: ['orders', 'mgr', f], queryFn: () => api<OrderRow[]>('GET', '/api/orders' + ordersQuery(f)) });
  const branches = useQuery({ queryKey: ['branches'], queryFn: () => api<{ id: number; branch_name: string }[]>('GET', '/api/branches'), staleTime: 10 * 60e3 });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = date !== 'all' && !branch && !st && q.data && branches.data ? branches.data.filter((b) => !q.data.some((r) => r.branch_id === b.id)) : [];
  const waiting = (q.data ?? []).filter((r) => r.status === 'SUBMITTED').length;

  const head = (
    <View style={{ gap: space.md, marginBottom: space.xs }}>
      <T muted>{t('Review, adjust and accept branch orders')}</T>
      <View style={os.row}>
        <T size="sm" weight="500" color={color.ink2}>{t('Date')}</T>
        {date === 'all' ? <View style={s.any}><T weight="600">{t('Any date')}</T></View> : <DateTimeField mode="date" label={t('Date')} value={date} onChange={(v) => setDate(v || 'all')} />}
        <View style={{ flex: 1 }} />
        <Button small kind="plain" label={t(date === 'all' ? 'Today' : 'Any date')} onPress={() => setDate(date === 'all' ? today : 'all')} />
      </View>
      <Choose label={t('Status')} value={status} onChange={setStatus} options={ORDER_FILTERS.map(([v, l]) => ({ value: v, label: t(l) }))} />
      <Choose label={t('Branch')} value={branch} onChange={setBranch} options={[{ value: '', label: t('All branches') }, ...(branches.data ?? []).map((b) => ({ value: String(b.id), label: b.branch_name }))]} />
      {q.data ? <T size="sm" muted>{t('{n} order(s)', { n: q.data.length }) + (waiting ? '  ·  ' + t('{n} waiting for approval', { n: waiting }) : '')}</T> : null}
    </View>
  );

  return (
    <Screen>
      <TopBar title={t('Daily Orders')} icon="receipt" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
        <FlatList
          data={q.data ?? []} keyExtractor={(o) => String(o.id)} ListHeaderComponent={head}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}
          renderItem={({ item: o }) => <OrderCard o={o} branch right={o.status === 'SUBMITTED' ? <T size="sm" weight="700" color={color.accent}>{t('Review') + ' ›'}</T> : undefined} />}
          ListEmptyComponent={q.isPending ? <Loading /> : <Empty icon="receipt-outline" text={t('No orders match these filters.')} />}
          ListFooterComponent={missing.length ? (
            <Card title={t('Not submitted for {date}', { date: fmtDate(date) })} style={{ marginTop: space.sm }}>
              <T muted>{missing.map((b) => b.branch_name).join(' · ')}</T>
            </Card>
          ) : undefined}
        />
      )}
    </Screen>
  );
}

const s = StyleSheet.create({
  any: { height: 38, borderRadius: radius.md, backgroundColor: color.chip, justifyContent: 'center', paddingHorizontal: 14 },
});
