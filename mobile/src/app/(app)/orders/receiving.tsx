// Branch "Receiving" (the website's #/receiving): deliveries on the way and the last ones received.
// With just one delivery on the way it opens that delivery straight away, like the website.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { Empty, Failed, OrderCard, os } from '@/components/OrdersUi';
import { Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import type { OrderRow } from '@/lib/orders-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Receiving() {
  const { t } = useSession();
  const way = useQuery({ queryKey: ['orders', 'on-the-way'], queryFn: () => api<OrderRow[]>('GET', '/api/orders?status=DISPATCHED') });
  const done = useQuery({ queryKey: ['orders', 'received'], queryFn: () => api<OrderRow[]>('GET', '/api/orders?status=RECEIVED') });
  useFocusEffect(useCallback(() => { void way.refetch(); void done.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  const first = way.data && !way.isRefetching && way.dataUpdatedAt;
  useEffect(() => { if (first && way.data?.length === 1) router.replace({ pathname: '/orders/receive/[id]', params: { id: String(way.data[0].id) } }); }, [first]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { void way.refetch(); void done.refetch(); };

  return (
    <Screen>
      <TopBar title={t('Receiving')} icon="checkmark-done" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {way.isPending ? <Loading /> : way.isError ? <Failed error={way.error} retry={refresh} /> : (
        <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]} refreshControl={<RefreshControl refreshing={way.isRefetching} onRefresh={refresh} tintColor={color.accent} />}>
          <T muted>{t('Confirm what actually arrived')}</T>
          <Card title={t('On the way')}>
            {way.data.length ? way.data.map((o) => (
              <OrderCard key={o.id} o={o} right={<Button small label={t('Receive')} icon="checkmark-done" onPress={() => router.push({ pathname: '/orders/receive/[id]', params: { id: String(o.id) } })} />} />
            )) : <Empty icon="car-outline" text={t('Nothing to receive right now.')} />}
          </Card>
          <Card title={t('Recently received')} bodyStyle={{ gap: space.sm }}>
            {(done.data ?? []).slice(0, 10).map((o) => <OrderCard key={o.id} o={o} />)}
            {done.data && !done.data.length ? <T muted>{t('None yet.')}</T> : null}
          </Card>
        </ScrollView>
      )}
    </Screen>
  );
}
