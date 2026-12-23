// Branch POS, Sales (the website's #/pos, administrator, CFO and accounts): what the POS iPads sold in a period, with
// the totals over every order of the period. Tap an order for its lines, payments and refunds. LazyWait is still the
// branches' POS; this is the test POS.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Empty, Failed, os } from '@/components/OrdersUi';
import { PosPeriod, PosTabs } from '@/components/PosOfficeUi';
import { Stat, Stats } from '@/components/StockUi';
import { Badge, Card, Loading, Note, PageHead, Screen, T, TopBar } from '@/components/ui';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { sar } from '@/lib/me-core';
import { POS_STATUS, POS_TYPES, posFilter, posQuery, type PosSales } from '@/lib/posoffice-core';
import { useSession } from '@/lib/session';
import { color } from '@/lib/theme';

export default function PosSalesScreen() {
  const { t } = useSession();
  const applied = posFilter(useLocalSearchParams());
  const r = useQuery({ queryKey: ['posoffice', 'sales', applied], queryFn: () => api<PosSales>('GET', `/api/pos/sales?${posQuery(applied)}`) });
  const d = r.data;
  return (
    <Screen>
      <TopBar title={t('Branch POS')} icon="cash-outline" onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      <ScrollView contentContainerStyle={os.wrap} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={r.isRefetching} onRefresh={() => { void r.refetch(); }} tintColor={color.accent} />}>
        <PageHead title={t('Branch POS')} sub={t('The test POS on the branch iPads: what they sold, their shifts, and the tills. LazyWait is still the branches’ POS.')} icon="cash-outline" />
        <PosTabs on="sales" f={applied} />
        <PosPeriod applied={applied} shown={d} branches={d?.branches} />
        {r.isPending ? <Loading /> : r.isError || !d ? <Failed error={r.error ?? new Error(t('Not found'))} retry={() => { void r.refetch(); }} /> : <>
          {d.training ? <Note tone="warn">{t('Training tills only: these sales are practice and are never counted.')}</Note> : null}
          <Stats>
            <Stat value={sar(d.totals.total_h)} label={t('Sales, VAT included (SAR)')} />
            <Stat value={String(d.totals.orders)} label={t('Orders')} />
            <Stat value={sar(d.totals.by_method.CASH ?? 0)} label={t('Cash (SAR)')} />
            <Stat value={sar(d.totals.by_method.CARD ?? 0)} label={t('Card (SAR)')} />
            <Stat value={sar(d.totals.vat_h)} label={t('VAT (SAR)')} />
            <Stat value={String(d.totals.voided)} label={t('Voided or refunded')} hot={d.totals.voided > 0} />
          </Stats>
          {!d.orders.length ? <Empty icon="receipt-outline" text={t('No sales from the POS iPads in this period.')} /> : (
            <Card title={t('Orders')}>
              <T size="xs" muted>{t('Select an order to see its lines and payments.')}</T>
              {d.orders.map((o) => {
                const [st, tone] = POS_STATUS[o.status] ?? [o.status, 'bad'];
                return (
                  <Pressable key={o.id} onPress={() => router.push({ pathname: '/posoffice/order', params: { id: String(o.id) } })} accessibilityRole="button"
                    style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: color.line, gap: 3 }}>
                    <View style={os.row}>
                      <T weight="700" style={{ flex: 1 }}>{o.order_no}</T>
                      <T weight="700">{sar(o.total_h)}</T>
                    </View>
                    <View style={[os.row, { flexWrap: 'wrap' }]}>
                      <Badge label={t(st)} tone={tone} />
                      <T size="xs" muted style={{ flex: 1 }}>{[t(POS_TYPES[o.order_type] ?? o.order_type), o.cashier].filter(Boolean).join(' · ')}</T>
                    </View>
                    <T size="xs" muted>{`${o.branch_name} · ${o.till_name} · ${fmtDateTime(o.created_at)}`}</T>
                    <T size="xs" muted>{`${t('VAT')} ${sar(o.vat_h)}${o.discount_h ? ` · ${t('Discount')} ${sar(o.discount_h)}` : ''}`}</T>
                  </Pressable>
                );
              })}
            </Card>
          )}
          {d.orders.length >= 1000 ? <Note tone="info">{t('Showing the latest 1000: narrow the filter.')}</Note> : null}
        </>}
      </ScrollView>
    </Screen>
  );
}
