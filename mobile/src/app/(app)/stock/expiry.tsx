// Warehouse or factory "Expiry Dates" (the website's #/expiry): lots that have expired or will soon, first in
// first out, so they are used or written off first.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Chips, Empty, Failed, ItemName, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { expiryBadge, type ExpRow } from '@/lib/stock-core';
import { useSession } from '@/lib/session';
import { color, space } from '@/lib/theme';

export default function Expiry() {
  const p = useLocalSearchParams<{ days?: string }>();
  const { t } = useSession();
  const insets = useSafeAreaInsets();
  const [days, setDays] = useState(['7', '14', '30'].includes(p.days ?? '') ? p.days! : '7');
  const q = useQuery({ queryKey: ['expiring', days], queryFn: () => api<ExpRow[]>('GET', '/api/expiring?days=' + days) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Screen>
      <TopBar title={t('Expiry Dates')} icon="time" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      {q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : (
        <FlatList
          data={q.data ?? []} keyExtractor={(r, i) => `${r.item_code}-${r.lot_code}-${i}`}
          contentContainerStyle={{ padding: space.lg, gap: space.sm, paddingBottom: insets.bottom + 40 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}
          ListHeaderComponent={
            <View style={{ gap: space.md, marginBottom: space.xs }}>
              <T muted>{t('Stock that has expired or will soon — use or write it off first')}</T>
              <View style={os.row}>
                <Chips items={[['7', t('Next {n} days', { n: 7 })], ['14', t('Next {n} days', { n: 14 })], ['30', t('Next {n} days', { n: 30 })]]} value={days} onChange={setDays} />
              </View>
              <Button small kind="plain" icon="pricetag" label={t('Write off stock')} onPress={() => router.push({ pathname: '/stock/adjust', params: { kind: 'WRITE_OFF' } })} style={{ alignSelf: 'flex-start' }} />
            </View>
          }
          renderItem={({ item: r }) => {
            const b = expiryBadge(r);
            return (
              <Card style={r.expired ? { borderColor: color.bad } : undefined}>
                <View style={os.row}>
                  <ItemName name={r.item_name} ar={r.item_name_ar} code={r.item_code} />
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <T size="lg" weight="700">{String(r.quantity)}</T>
                    <Badge tone={b.tone} label={t(b.phrase, b.vars)} />
                  </View>
                </View>
                <T size="sm" muted>{[t('Expires {date}', { date: fmtDate(r.expiry_date) }), r.lot_code ? t('Lot {lot}', { lot: r.lot_code }) + (r.supplier_lot ? ` (${r.supplier_lot})` : '') : null, t('Received {date}', { date: fmtDate(r.lot_date) })].filter(Boolean).join(' · ')}</T>
              </Card>
            );
          }}
          ListEmptyComponent={q.isPending ? <Loading /> : <Empty icon="time-outline" text={t('Nothing is expiring in this period.')} />}
          ListFooterComponent={<T size="sm" muted style={{ marginTop: space.md }}>{t('Quantities are an estimate: the system assumes the stock that expires first leaves first. Lot D = a supplier delivery number, P = a production batch number. The picking sheet says which lots to pick from, and the bell warns 3 days before a lot expires. Enter an expiry date when receiving goods or recording production to see items here.')}</T>}
        />
      )}
    </Screen>
  );
}
