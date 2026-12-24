// "Direct Sales" (the website's #/direct-sales): goods sold from the warehouse or factory straight to a customer, by
// state. The manager records a sale; accounts, the CFO and the administrator see both warehouses.
import { useQuery } from '@tanstack/react-query';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Chips, Empty, Failed, os } from '@/components/OrdersUi';
import { Badge, Button, Card, Loading, Screen, SourceTag, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { DS_STATE, DS_TABS, type DsRow, type DsTab } from '@/lib/directsales-core';
import { fmtDate } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function DirectSales() {
  const p = useLocalSearchParams<{ tab?: string }>();
  const { t, user } = useSession();
  const mgr = user?.role === 'WAREHOUSE_MANAGER';
  const [tab, setTab] = useState<DsTab>(DS_TABS.some(([k]) => k === p.tab) ? p.tab as DsTab : 'open');
  const statuses = DS_TABS.find(([k]) => k === tab)![2];
  const q = useQuery({ queryKey: ['direct', 'list', tab], queryFn: () => api<DsRow[]>('GET', '/api/direct-sales?status=' + statuses) });
  useFocusEffect(useCallback(() => { void q.refetch(); }, [])); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen>
      <TopBar title={t('Direct Sales')} icon="pricetag" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={[os.wrap, { paddingBottom: 60 }]}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { void q.refetch(); }} tintColor={color.accent} />}>
        <T muted>{t('Goods sold from the warehouse or factory straight to a customer')}</T>
        {mgr ? <Button small label={t('New sale')} icon="add" onPress={() => router.push('/direct/new')} />
          : <Button small kind="plain" label={t('Selling prices')} icon="pricetags" onPress={() => router.push('/direct/prices')} />}
        <Chips items={DS_TABS.map(([k, l]) => [k, t(l)] as [DsTab, string])} value={tab} onChange={setTab} />
        {q.isPending ? <Loading /> : q.isError ? <Failed error={q.error} retry={() => { void q.refetch(); }} /> : q.data.map((x) => (
          <Pressable key={x.id} accessibilityRole="link" onPress={() => router.push({ pathname: '/direct/[id]', params: { id: String(x.id) } })} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <Card>
              <View style={os.row}>
                <T weight="700" style={{ flex: 1 }}>{x.number}</T>
                {!mgr ? <SourceTag code={x.source_code} /> : null}
                <Badge label={t(DS_STATE[x.status][0])} tone={DS_STATE[x.status][1]} />
              </View>
              <T weight="600">{x.customer_name}</T>
              <T size="sm" muted numberOfLines={2}>{x.items.slice(0, 3).join(', ') + (x.items.length > 3 ? ` +${x.items.length - 3}` : '')}</T>
              <View style={os.row}>
                <T size="sm" muted style={{ flex: 1 }}>{[fmtDate(x.sale_date), x.invoice_number].filter(Boolean).join(' · ')}</T>
                <T weight="700">{sar(x.subtotal_h)}</T>
              </View>
            </Card>
          </Pressable>
        ))}
        {q.data && !q.data.length ? <Empty icon="pricetag-outline" text={t('No sales here.')} /> : null}
        {q.data?.length ? <T size="xs" muted>{t('Prices before VAT')}</T> : null}
      </ScrollView>
    </Screen>
  );
}
